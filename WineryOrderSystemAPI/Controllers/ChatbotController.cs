using AutoMapper;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using System.Security.Claims;
using WineryOrderSystemAPI.Data;
using WineryOrderSystemAPI.DTOs;
using WineryOrderSystemAPI.Models;
using WineryOrderSystemAPI.Services;

namespace WineryOrderSystemAPI.Controllers
{
    [Route("api/[controller]")]
    [ApiController]
    public class ChatbotController : ControllerBase
    {
        private readonly IChatbotService _chatbotService;
        private readonly WineryDbContext _context;
        private readonly IMapper _mapper;

        public ChatbotController(IChatbotService chatbotService, WineryDbContext context, IMapper mapper)
        {
            _chatbotService = chatbotService;
            _context = context;
            _mapper = mapper;
        }

        private int GetCurrentUserId() =>
            int.Parse(User.FindFirst(ClaimTypes.NameIdentifier)!.Value);

        // POST: api/Chatbot/message
        [Authorize]
        [HttpPost("message")]
        public async Task<IActionResult> SendMessage([FromBody] ChatPromptDto request)
        {
            if (string.IsNullOrWhiteSpace(request.Prompt))
                return BadRequest("Prompt cannot be empty.");

            var currentUserId = GetCurrentUserId();
            request.UserId = currentUserId;

            if (request.SessionId.HasValue && request.SessionId.Value > 0)
            {
                var ownsSession = await _context.ChatSessions
                    .AnyAsync(s => s.SessionId == request.SessionId.Value && s.UserId == currentUserId);

                if (!ownsSession)
                    request.SessionId = null;
            }

            var response = await _chatbotService.ProcessUserMessageAsync(request);
            return Ok(response);
        }

        // GET: api/Chatbot/session/{sessionId}/history
        [Authorize]
        [HttpGet("session/{sessionId:int}/history")]
        public async Task<IActionResult> GetSessionHistory(int sessionId)
        {
            var currentUserId = GetCurrentUserId();
            var session = await _context.ChatSessions.FindAsync(sessionId);
            if (session == null)
                return NotFound("Chat session not found.");

            if (session.UserId != currentUserId && !User.IsInRole("Admin"))
                return Forbid();

            var history = await _context.ChatMessages
                .Where(m => m.SessionId == sessionId)
                .OrderBy(m => m.SentAt)
                .Select(m => new
                {
                    m.MessageId,
                    m.MessageText,
                    m.IsBot,
                    m.SentAt
                })
                .ToListAsync();

            return Ok(history);
        }

        // POST: api/Chatbot/faqs/add
        [Authorize(Roles = "Admin")]
        [HttpPost("faqs/add")]
        public async Task<IActionResult> AddFaq([FromBody] FaqCreateDto dto)
        {
            var faq = _mapper.Map<Faq>(dto);

            _context.Faqs.Add(faq);
            await _context.SaveChangesAsync();

            return Ok(new { Message = "FAQ added successfully.", FaqId = faq.FaqId });
        }

        // GET: api/Chatbot/faqs
        [HttpGet("faqs")]
        public async Task<IActionResult> GetFaqs()
        {
            var faqs = await _context.Faqs.ToListAsync();
            return Ok(faqs);
        }

        // POST: api/Chatbot/policies
        [Authorize(Roles = "Admin")]
        [HttpPost("policies")]
        public async Task<IActionResult> AddPolicy([FromBody] PolicyCreateDto dto)
        {
            if (string.IsNullOrWhiteSpace(dto.Topic) || string.IsNullOrWhiteSpace(dto.Content))
                return BadRequest("Topic and content are required.");

            var policy = _mapper.Map<BusinessPolicy>(dto);
            policy.Topic = dto.Topic.Trim();
            policy.Content = dto.Content.Trim();

            _context.BusinessPolicies.Add(policy);
            await _context.SaveChangesAsync();
            return Ok(new { Message = "Policy added.", PolicyId = policy.PolicyId });
        }

        // GET: api/Chatbot/policies
        [HttpGet("policies")]
        public async Task<IActionResult> GetPolicies()
        {
            var policies = await _context.BusinessPolicies
                .AsNoTracking()
                .OrderByDescending(p => p.PolicyId)
                .ToListAsync();
            return Ok(policies);
        }

        // PUT: api/Chatbot/policies/{id}
        [Authorize(Roles = "Admin")]
        [HttpPut("policies/{id:int}")]
        public async Task<IActionResult> UpdatePolicy(int id, [FromBody] PolicyCreateDto dto)
        {
            if (string.IsNullOrWhiteSpace(dto.Topic) || string.IsNullOrWhiteSpace(dto.Content))
                return BadRequest("Topic and content are required.");

            var policy = await _context.BusinessPolicies.FindAsync(id);
            if (policy == null)
                return NotFound("Business policy not found.");

            policy.Topic = dto.Topic.Trim();
            policy.Content = dto.Content.Trim();

            await _context.SaveChangesAsync();
            return Ok(new { Message = "Policy updated.", PolicyId = policy.PolicyId });
        }

        // DELETE: api/Chatbot/policies/{id}
        [Authorize(Roles = "Admin")]
        [HttpDelete("policies/{id:int}")]
        public async Task<IActionResult> DeletePolicy(int id)
        {
            var policy = await _context.BusinessPolicies.FindAsync(id);
            if (policy == null)
                return NotFound("Business policy not found.");

            _context.BusinessPolicies.Remove(policy);
            await _context.SaveChangesAsync();
            return Ok(new { Message = "Policy deleted." });
        }
    }
}