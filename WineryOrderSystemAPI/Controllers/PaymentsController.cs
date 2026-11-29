using AutoMapper;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using System.Security.Claims;
using System.Text.Json;
using WineryOrderSystemAPI.Data;
using WineryOrderSystemAPI.DTOs;
using WineryOrderSystemAPI.Models;
using WineryOrderSystemAPI.Services;

namespace WineryOrderSystemAPI.Controllers
{
    [Authorize]
    [ApiController]
    [Route("api/v1/[controller]")]
    public class PaymentsController : ControllerBase
    {
        private readonly WineryDbContext _context;
        private readonly XenditService _xenditService;
        private readonly IMapper _mapper;
        private readonly IConfiguration _config;

        public PaymentsController(
            WineryDbContext context,
            XenditService xenditService,
            IMapper mapper,
            IConfiguration config)
        {
            _context = context;
            _xenditService = xenditService;
            _mapper = mapper;
            _config = config;
        }

        private int GetCurrentUserId() =>
            int.Parse(User.FindFirst(ClaimTypes.NameIdentifier)!.Value);

        private bool IsStaffOrAdmin() =>
            User.IsInRole("Admin") || User.IsInRole("Staff");

        private static bool TryExtractOrderId(string? externalId, out int orderId)
        {
            orderId = 0;
            if (string.IsNullOrWhiteSpace(externalId)) return false;
            if (int.TryParse(externalId, out orderId)) return true;

            // Supports "ORDER-{orderId}-{timestamp}"
            var parts = externalId.Split('-');
            return parts.Length >= 2 && int.TryParse(parts[1], out orderId);
        }

        private async Task RestoreOrderStockAsync(Order order)
        {
            var items = order.OrderItems.Any()
                ? order.OrderItems.ToList()
                : await _context.OrderItems.Where(oi => oi.OrderId == order.OrderId).ToListAsync();

            foreach (var item in items)
            {
                var wine = await _context.Wines.FindAsync(item.ProductId);
                if (wine != null)
                    wine.StockQuantity += item.Quantity;
            }
        }

        // POST: api/v1/Payments/create-invoice/{orderId}
        [Authorize(Roles = "Customer,Admin")]
        [HttpPost("create-invoice/{orderId:int}")]
        public async Task<ActionResult> CreateInvoice(int orderId)
        {
            var currentUserId = GetCurrentUserId();

            var order = await _context.Orders
                .Include(o => o.User)
                .Include(o => o.OrderItems)
                .FirstOrDefaultAsync(o => o.OrderId == orderId);

            if (order == null)
                return NotFound("Order does not exist.");

            if (order.UserId != currentUserId && !User.IsInRole("Admin"))
                return Forbid();

            if (order.Status != "Pending" && order.Status != "PendingPayment")
                return BadRequest($"Order #{orderId} cannot be paid (current status: {order.Status}).");

            // Check existing pending invoice so we don't create duplicates or double-charge
            var existingPending = await _context.Payments
                .Where(p => p.OrderId == orderId && p.Status == "Pending" && !string.IsNullOrEmpty(p.ProviderPaymentId))
                .OrderByDescending(p => p.CreatedAt)
                .FirstOrDefaultAsync();

            if (existingPending != null)
            {
                var live = await _xenditService.GetInvoiceAsync(existingPending.ProviderPaymentId!);
                if (live != null)
                {
                    if (live.Status == "PAID" || live.Status == "SETTLED")
                    {
                        existingPending.Status = "Paid";
                        existingPending.PaidAt = DateTime.UtcNow;
                        existingPending.PaymentMethod = live.PaymentChannel ?? live.PaymentMethod;
                        order.Status = "Paid";
                        await _context.SaveChangesAsync();
                        return BadRequest("This order has already been paid.");
                    }

                    if (live.Status == "PENDING" && !string.IsNullOrWhiteSpace(live.InvoiceUrl))
                    {
                        return Ok(new
                        {
                            paymentId = existingPending.PaymentId,
                            orderId = order.OrderId,
                            invoiceUrl = live.InvoiceUrl,
                            status = live.Status,
                            amount = live.Amount
                        });
                    }

                    if (live.Status == "EXPIRED")
                    {
                        existingPending.Status = "Expired";
                        await _context.SaveChangesAsync();
                    }
                }
            }

            var payment = new Payment
            {
                OrderId = order.OrderId,
                PaymentProvider = "Xendit",
                Amount = order.TotalAmount,
                Currency = "PHP",
                Status = "Pending",
                CreatedAt = DateTime.UtcNow
            };

            _context.Payments.Add(payment);
            order.Status = "PendingPayment";
            await _context.SaveChangesAsync();

            try
            {
                var externalId = $"ORDER-{order.OrderId}-{DateTimeOffset.UtcNow.ToUnixTimeSeconds()}";
                var invoice = await _xenditService.CreateInvoiceAsync(
                    externalId: externalId,
                    orderId: order.OrderId,
                    amount: order.TotalAmount,
                    description: $"Oak Vine Cellar Order #{order.OrderId}",
                    customerEmail: order.User?.Email
                );

                if (invoice == null || string.IsNullOrWhiteSpace(invoice.InvoiceUrl))
                    return StatusCode(500, "Failed to create Xendit invoice.");

                payment.ProviderPaymentId = invoice.Id;
                await _context.SaveChangesAsync();

                return Ok(new
                {
                    paymentId = payment.PaymentId,
                    orderId = order.OrderId,
                    invoiceUrl = invoice.InvoiceUrl,
                    status = invoice.Status,
                    amount = invoice.Amount
                });
            }
            catch (Exception ex)
            {
                payment.Status = "Failed";
                await _context.SaveChangesAsync();
                return StatusCode(500, $"Payment creation failed: {ex.Message}");
            }
        }

        // POST: api/v1/Payments/sync/{orderId}
        // Verifies live Xendit status automatically (works on localhost & production)
        [Authorize(Roles = "Customer,Staff,Admin")]
        [HttpPost("sync/{orderId:int}")]
        public async Task<IActionResult> SyncOrderPayment(int orderId)
        {
            var currentUserId = GetCurrentUserId();

            var order = await _context.Orders
                .Include(o => o.OrderItems)
                .FirstOrDefaultAsync(o => o.OrderId == orderId);

            if (order == null)
                return NotFound("Order not found.");

            if (order.UserId != currentUserId && !IsStaffOrAdmin())
                return Forbid();

            var payment = await _context.Payments
                .Where(p => p.OrderId == orderId && !string.IsNullOrEmpty(p.ProviderPaymentId))
                .OrderByDescending(p => p.CreatedAt)
                .FirstOrDefaultAsync();

            if (payment != null && (order.Status == "Pending" || order.Status == "PendingPayment"))
            {
                var live = await _xenditService.GetInvoiceAsync(payment.ProviderPaymentId!);
                if (live != null)
                {
                    if (live.Status == "PAID" || live.Status == "SETTLED")
                    {
                        payment.Status = "Paid";
                        payment.PaidAt = DateTime.UtcNow;
                        payment.PaymentMethod = live.PaymentChannel ?? live.PaymentMethod;
                        order.Status = "Paid";
                        await _context.SaveChangesAsync();
                    }
                    else if (live.Status == "EXPIRED")
                    {
                        payment.Status = "Expired";
                        order.Status = "PaymentExpired";
                        await RestoreOrderStockAsync(order);
                        await _context.SaveChangesAsync();
                    }
                }
            }

            var isPaid = order.Status is "Paid" or "Processing" or "Completed";
            return Ok(new
            {
                orderId = order.OrderId,
                orderStatus = order.Status,
                paymentStatus = payment?.Status ?? "None",
                paymentMethod = payment?.PaymentMethod ?? "Xendit",
                verifiedPaid = isPaid
            });
        }

        // POST: api/v1/Payments/webhook
        [AllowAnonymous]
        [HttpPost("webhook")]
        public async Task<IActionResult> XenditWebhook()
        {
            var expectedToken = _config["Xendit:WebhookToken"];
            if (!string.IsNullOrWhiteSpace(expectedToken))
            {
                var incomingToken = Request.Headers["x-callback-token"].FirstOrDefault();
                if (!string.Equals(incomingToken, expectedToken, StringComparison.Ordinal))
                    return Unauthorized("Invalid Xendit callback token.");
            }

            using var reader = new StreamReader(Request.Body);
            var body = await reader.ReadToEndAsync();

            using var document = JsonDocument.Parse(body);
            var root = document.RootElement;

            var status = root.TryGetProperty("status", out var stProp) ? stProp.GetString() : null;
            var externalId = root.TryGetProperty("external_id", out var extProp) ? extProp.GetString() : null;
            var invoiceId = root.TryGetProperty("id", out var idProp) ? idProp.GetString() : null;
            var channel = root.TryGetProperty("payment_channel", out var chProp) ? chProp.GetString() : null;
            var method = root.TryGetProperty("payment_method", out var mProp) ? mProp.GetString() : null;

            if (!TryExtractOrderId(externalId, out int orderId))
                return BadRequest();

            var order = await _context.Orders
                .Include(o => o.OrderItems)
                .FirstOrDefaultAsync(o => o.OrderId == orderId);

            if (order == null)
                return NotFound();

            var payment = await _context.Payments
                .FirstOrDefaultAsync(p => p.OrderId == orderId && p.ProviderPaymentId == invoiceId);

            if (payment == null)
                return NotFound();

            payment.RawResponse = body;

            if (status == "PAID" || status == "SETTLED")
            {
                payment.Status = "Paid";
                payment.PaidAt = DateTime.UtcNow;
                payment.PaymentMethod = channel ?? method ?? payment.PaymentMethod;
                if (order.Status == "Pending" || order.Status == "PendingPayment")
                    order.Status = "Paid";
            }
            else if (status == "EXPIRED")
            {
                payment.Status = "Expired";
                if (order.Status == "Pending" || order.Status == "PendingPayment")
                {
                    order.Status = "PaymentExpired";
                    await RestoreOrderStockAsync(order);
                }
            }

            await _context.SaveChangesAsync();
            return Ok();
        }

        // GET: api/v1/Payments/{id}
        [Authorize(Roles = "Staff,Admin")]
        [HttpGet("{id:int}")]
        public async Task<ActionResult<PaymentReadDto>> GetPayment(int id)
        {
            var payment = await _context.Payments.FindAsync(id);
            if (payment == null)
                return NotFound();

            return Ok(_mapper.Map<PaymentReadDto>(payment));
        }
    }
}