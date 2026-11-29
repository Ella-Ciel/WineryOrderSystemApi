using AutoMapper;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using System.Security.Claims;
using System.Security.Cryptography;
using WineryOrderSystemAPI.Data;
using WineryOrderSystemAPI.DTOs;
using WineryOrderSystemAPI.Models;
using WineryOrderSystemAPI.Services;

namespace WineryOrderSystemAPI.Controllers
{
    [ApiController]
    [Route("api/v1/[controller]")]
    public class AuthController : ControllerBase
    {
        private readonly WineryDbContext _context;
        private readonly TokenService _tokenService;
        private readonly IMapper _mapper;
        private readonly IMemoryCache _cache;
        private readonly IWebHostEnvironment _env;

        public AuthController(
            WineryDbContext context,
            TokenService tokenService,
            IMapper mapper,
            IMemoryCache cache,
            IWebHostEnvironment env)
        {
            _context = context;
            _tokenService = tokenService;
            _mapper = mapper;
            _cache = cache;
            _env = env;
        }

        // POST: api/v1/Auth/register
        [HttpPost("register")]
        public async Task<ActionResult<AuthResponseDto>> Register([FromBody] RegisterDto dto)
        {
            if (await _context.Users.AnyAsync(u => u.Email == dto.Email))
                return BadRequest("Email already registered.");

            var (hash, salt) = PasswordHelper.HashPassword(dto.Password);

            var user = _mapper.Map<User>(dto);
            user.PasswordHash = hash;
            user.PasswordSalt = salt;
            user.RoleId = 3;

            _context.Users.Add(user);
            await _context.SaveChangesAsync();

            await _context.Entry(user).Reference(u => u.Role).LoadAsync();

            var response = _mapper.Map<AuthResponseDto>(user);
            response.Token = _tokenService.GenerateToken(user);

            return Ok(response);
        }

        // POST: api/v1/Auth/login
        [HttpPost("login")]
        public async Task<ActionResult<AuthResponseDto>> Login([FromBody] LoginDto dto)
        {
            var user = await _context.Users
                .Include(u => u.Role)
                .FirstOrDefaultAsync(u => u.Email == dto.Email);

            if (user == null || !PasswordHelper.VerifyPassword(dto.Password, user.PasswordHash, user.PasswordSalt))
                return Unauthorized("Invalid email or password.");

            var response = _mapper.Map<AuthResponseDto>(user);
            response.Token = _tokenService.GenerateToken(user);

            return Ok(response);
        }

        // POST: api/v1/Auth/forgot-password
        [HttpPost("forgot-password")]
        public async Task<IActionResult> ForgotPassword([FromBody] ForgotPasswordDto dto)
        {
            var normalizedEmail = dto.Email.Trim().ToLowerInvariant();
            var user = await _context.Users.FirstOrDefaultAsync(u => u.Email.ToLower() == normalizedEmail);

            if (user == null)
            {
                return Ok(new { message = "If that email is registered, a 6-digit reset code has been generated." });
            }

            var code = RandomNumberGenerator.GetInt32(100000, 999999).ToString();
            var cacheKey = $"pwd_reset_{normalizedEmail}";
            _cache.Set(cacheKey, code, TimeSpan.FromMinutes(5));

            return Ok(new
            {
                message = "A 6-digit reset code has been generated (valid for 5 minutes).",
                devCode = _env.IsDevelopment() ? code : null
            });
        }

        // POST: api/v1/Auth/reset-password
        [HttpPost("reset-password")]
        public async Task<IActionResult> ResetPassword([FromBody] ResetPasswordDto dto)
        {
            var normalizedEmail = dto.Email.Trim().ToLowerInvariant();
            var cacheKey = $"pwd_reset_{normalizedEmail}";

            if (!_cache.TryGetValue(cacheKey, out string? storedCode) ||
                !string.Equals(storedCode, dto.ResetCode.Trim(), StringComparison.Ordinal))
            {
                return BadRequest("Invalid or expired reset code.");
            }

            var user = await _context.Users.FirstOrDefaultAsync(u => u.Email.ToLower() == normalizedEmail);
            if (user == null)
                return NotFound("Account not found.");

            var (hash, salt) = PasswordHelper.HashPassword(dto.NewPassword);
            user.PasswordHash = hash;
            user.PasswordSalt = salt;

            await _context.SaveChangesAsync();
            _cache.Remove(cacheKey);

            return Ok(new { message = "Password reset successfully. You can now sign in." });
        }

        // POST: api/v1/Auth/change-password
        [Authorize]
        [HttpPost("change-password")]
        public async Task<IActionResult> ChangePassword([FromBody] ChangePasswordDto dto)
        {
            var userId = int.Parse(User.FindFirst(ClaimTypes.NameIdentifier)!.Value);
            var user = await _context.Users.FindAsync(userId);
            if (user == null)
                return NotFound("User not found.");

            if (!PasswordHelper.VerifyPassword(dto.CurrentPassword, user.PasswordHash, user.PasswordSalt))
                return BadRequest("Current password is incorrect.");

            if (dto.CurrentPassword == dto.NewPassword)
                return BadRequest("New password must be different from your current password.");

            var (hash, salt) = PasswordHelper.HashPassword(dto.NewPassword);
            user.PasswordHash = hash;
            user.PasswordSalt = salt;

            await _context.SaveChangesAsync();
            return Ok(new { message = "Password updated successfully." });
        }
    }
}