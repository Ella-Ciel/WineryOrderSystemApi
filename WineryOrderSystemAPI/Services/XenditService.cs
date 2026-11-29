using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace WineryOrderSystemAPI.Services
{
    public class XenditService
    {
        private readonly HttpClient _httpClient;
        private readonly IConfiguration _config;

        public XenditService(HttpClient httpClient, IConfiguration config)
        {
            _httpClient = httpClient;
            _config = config;

            var secretKey = _config["Xendit:SecretKey"];
            if (string.IsNullOrEmpty(secretKey))
                throw new Exception("Xendit SecretKey is missing in appsettings.json");

            var authToken = Convert.ToBase64String(Encoding.ASCII.GetBytes(secretKey + ":"));

            _httpClient.BaseAddress = new Uri("https://api.xendit.co/");
            _httpClient.DefaultRequestHeaders.Authorization =
                new AuthenticationHeaderValue("Basic", authToken);
        }

        private static string AppendOrderId(string? baseUrl, int orderId)
        {
            if (string.IsNullOrWhiteSpace(baseUrl)) return string.Empty;
            var parts = baseUrl.Split('#', 2);
            var sep = parts[0].Contains('?') ? "&" : "?";
            var withQuery = $"{parts[0]}{sep}orderId={orderId}";
            return parts.Length > 1 ? $"{withQuery}#{parts[1]}" : withQuery;
        }

        public async Task<XenditInvoiceResponse?> CreateInvoiceAsync(
            string externalId,
            int orderId,
            decimal amount,
            string description,
            string? customerEmail = null)
        {
            var payload = new
            {
                external_id = externalId,
                amount = amount,
                description = description,
                currency = "PHP",
                invoice_duration = 86400,
                success_redirect_url = AppendOrderId(_config["Xendit:SuccessRedirectUrl"], orderId),
                failure_redirect_url = AppendOrderId(_config["Xendit:FailureRedirectUrl"], orderId),
                payer_email = customerEmail
            };

            var content = new StringContent(
                JsonSerializer.Serialize(payload),
                Encoding.UTF8,
                "application/json");

            var response = await _httpClient.PostAsync("v2/invoices", content);
            var responseBody = await response.Content.ReadAsStringAsync();

            if (!response.IsSuccessStatusCode)
                throw new Exception($"Xendit error: {response.StatusCode} - {responseBody}");

            return JsonSerializer.Deserialize<XenditInvoiceResponse>(responseBody,
                new JsonSerializerOptions { PropertyNameCaseInsensitive = true });
        }

        public async Task<XenditInvoiceResponse?> GetInvoiceAsync(string invoiceId)
        {
            if (string.IsNullOrWhiteSpace(invoiceId)) return null;

            var response = await _httpClient.GetAsync($"v2/invoices/{Uri.EscapeDataString(invoiceId)}");
            if (!response.IsSuccessStatusCode) return null;

            var body = await response.Content.ReadAsStringAsync();
            return JsonSerializer.Deserialize<XenditInvoiceResponse>(body,
                new JsonSerializerOptions { PropertyNameCaseInsensitive = true });
        }

        public async Task<bool> ExpireInvoiceAsync(string invoiceId)
        {
            if (string.IsNullOrWhiteSpace(invoiceId)) return false;

            var response = await _httpClient.PostAsync(
                $"invoices/{Uri.EscapeDataString(invoiceId)}/expire!",
                new StringContent("{}", Encoding.UTF8, "application/json"));

            return response.IsSuccessStatusCode;
        }
    }

    public class XenditInvoiceResponse
    {
        [JsonPropertyName("id")]
        public string Id { get; set; } = string.Empty;

        [JsonPropertyName("external_id")]
        public string ExternalId { get; set; } = string.Empty;

        [JsonPropertyName("status")]
        public string Status { get; set; } = string.Empty;

        [JsonPropertyName("invoice_url")]
        public string InvoiceUrl { get; set; } = string.Empty;

        [JsonPropertyName("amount")]
        public decimal Amount { get; set; }

        [JsonPropertyName("payment_method")]
        public string? PaymentMethod { get; set; }

        [JsonPropertyName("payment_channel")]
        public string? PaymentChannel { get; set; }
    }
}