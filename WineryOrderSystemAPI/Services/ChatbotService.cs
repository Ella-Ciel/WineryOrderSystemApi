using Microsoft.EntityFrameworkCore;
using Polly;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using WineryOrderSystemAPI.Data;
using WineryOrderSystemAPI.DTOs;
using WineryOrderSystemAPI.Models;

namespace WineryOrderSystemAPI.Services
{
    public class ChatbotService : IChatbotService
    {
        private readonly WineryDbContext _primaryContext;
        private readonly WineryReadDbContext _secondaryContext;
        private readonly HttpClient _httpClient;
        private readonly IConfiguration _configuration;

        public ChatbotService(
            WineryDbContext primaryContext,
            WineryReadDbContext secondaryContext,
            HttpClient httpClient,
            IConfiguration configuration)
        {
            _primaryContext = primaryContext;
            _secondaryContext = secondaryContext;
            _httpClient = httpClient;
            _configuration = configuration;
        }

        public async Task<ChatResponseDto> ProcessUserMessageAsync(ChatPromptDto request)
        {
            ChatSession session;
            if (request.SessionId.HasValue && request.SessionId > 0)
            {
                session = await _primaryContext.ChatSessions.FindAsync(request.SessionId.Value)
                          ?? await CreateNewSessionAsync(request.UserId);
            }
            else
            {
                session = await CreateNewSessionAsync(request.UserId);
            }

            var history = await _primaryContext.ChatMessages
                .AsNoTracking()
                .Where(m => m.SessionId == session.SessionId)
                .OrderByDescending(m => m.SentAt)
                .Take(8)
                .ToListAsync();
            history.Reverse();

            _primaryContext.ChatMessages.Add(new ChatMessage
            {
                SessionId = session.SessionId,
                MessageText = request.Prompt,
                IsBot = false,
                SentAt = DateTime.UtcNow
            });

            string replyText = await FetchLiveGrokResponseAsync(request.Prompt, history);
            bool isFromFaq = false;

            _primaryContext.ChatMessages.Add(new ChatMessage
            {
                SessionId = session.SessionId,
                MessageText = replyText,
                IsBot = true,
                SentAt = DateTime.UtcNow
            });

            await _primaryContext.SaveChangesAsync();

            return new ChatResponseDto
            {
                SessionId = session.SessionId,
                Response = replyText,
                IsFromFaq = isFromFaq
            };
        }

        private async Task<ChatSession> CreateNewSessionAsync(int userId)
        {
            var session = new ChatSession
            {
                UserId = userId,
                StartedAt = DateTime.UtcNow
            };
            _primaryContext.ChatSessions.Add(session);
            await _primaryContext.SaveChangesAsync();
            return session;
        }

        private async Task<string> FetchLiveGrokResponseAsync(string userPrompt, List<ChatMessage> history)
        {
            var apiKey = _configuration["Grok:ApiKey"];
            if (string.IsNullOrWhiteSpace(apiKey))
            {
                return "AI key is missing in appsettings.json.";
            }

            var requestUrl = _configuration["Grok:BaseUrl"] ?? "https://api.x.ai/v1/chat/completions";

            var winesTask = _primaryContext.Wines
                .AsNoTracking()
                .Select(w => $"{w.WineName} ({w.Category}): Price=₱{w.Price}, Stock={w.StockQuantity}")
                .ToListAsync();

            var topSalesTask = _secondaryContext.FactSales
                .AsNoTracking()
                .Include(f => f.WineKeyNavigation)
                .GroupBy(f => f.WineKeyNavigation.WineName)
                .Select(g => $"{g.Key} (Total Sales: ₱{g.Sum(x => x.TotalRevenue)})")
                .Take(3)
                .ToListAsync();

            await Task.WhenAll(winesTask, topSalesTask);

            var winesSummary = await winesTask;
            var topSalesSummary = await topSalesTask;
            var policies = await _primaryContext.BusinessPolicies
                .AsNoTracking()
                .Select(p => $"{p.Topic}: {p.Content}")
                .ToListAsync();

            var faqs = await _primaryContext.Faqs
                .AsNoTracking()
                .Select(f => $"{f.Question} {f.Answer}")
                .ToListAsync();

            string systemContext = $"SYSTEM DATA CONTEXT:\n" +
                       $"Business policies:\n- {string.Join("\n- ", policies)}\n" +
                       $"FAQs:\n- {string.Join("\n- ", faqs)}\n" +
                       $"Available Catalog & Stock:\n- {string.Join("\n- ", winesSummary)}\n" +
                       $"Top Revenue Wines (Analytics):\n- {string.Join("\n- ", topSalesSummary)}\n";

            string fullSystemPrompt =
                "You are the Oak Vine Cellar chat assistant. Talk like a helpful store staff member, not a formal manual. " +
                "Match the user's tone. If they write a short casual message, answer in one or two short sentences. " +
                "If they use Taglish, answer in Taglish. If they use slang, use light slang. Use contractions. " +
                "Do not start with 'Certainly', 'Sure', or 'As an AI'. Do not use bullet points unless the user asked for a list. " +
                "Answer only winery topics: wines, prices, stock, orders, payments, delivery, returns, roles, and the policies below. " +
                "If the topic is unrelated, casually steer back. Example: 'Haha, I only know the cellar. Want a wine, an order, or delivery?' " +
                "Use the facts below. Do not invent prices or stock.\n\n" +
                systemContext;

            var messages = new List<object>
            {
                new { role = "system", content = fullSystemPrompt }
            };

            foreach (var message in history)
            {
                messages.Add(new
                {
                    role = message.IsBot ? "assistant" : "user",
                    content = message.MessageText
                });
            }

            messages.Add(new { role = "user", content = userPrompt });

            var retryPolicy = Policy
                .HandleResult<HttpResponseMessage>(r => (int)r.StatusCode == 429 || (int)r.StatusCode >= 500)
                .WaitAndRetryAsync(
                    retryCount: 1,
                    sleepDurationProvider: attempt => TimeSpan.FromSeconds(2)
                );

            var candidateModels = _configuration.GetSection("Grok:Models").Get<string[]>()
                                  ?? new[] { "grok-3-mini", "grok-3" };

            string lastRawError = string.Empty;
            _httpClient.Timeout = TimeSpan.FromSeconds(30);

            foreach (var model in candidateModels)
            {
                var requestBody = new
                {
                    model = model,
                    messages = messages,
                    temperature = 0.7
                };

                try
                {
                    var response = await retryPolicy.ExecuteAsync(async () =>
                    {
                        var jsonPayload = JsonSerializer.Serialize(requestBody);
                        using var httpRequest = new HttpRequestMessage(HttpMethod.Post, requestUrl);
                        httpRequest.Headers.Authorization = new AuthenticationHeaderValue("Bearer", apiKey);
                        httpRequest.Content = new StringContent(jsonPayload, Encoding.UTF8, "application/json");

                        return await _httpClient.SendAsync(httpRequest);
                    });

                    if (response.IsSuccessStatusCode)
                    {
                        var jsonResponse = await response.Content.ReadAsStringAsync();
                        using var doc = JsonDocument.Parse(jsonResponse);

                        var reply = doc.RootElement
                            .GetProperty("choices")[0]
                            .GetProperty("message")
                            .GetProperty("content")
                            .GetString();

                        return reply ?? "I'm sorry, I couldn't generate a response.";
                    }

                    lastRawError = await response.Content.ReadAsStringAsync();
                }
                catch (TaskCanceledException)
                {
                    return "Error: Request to Grok timed out after 30 seconds. Please check your network connection.";
                }
                catch (Exception ex)
                {
                    return $"Error connecting to AI service: {ex.Message}";
                }
            }

            return $"Grok API Error: {lastRawError}";
        }
    }
}