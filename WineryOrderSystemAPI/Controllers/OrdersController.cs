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
    [ApiController]
    [Route("api/v1/[controller]")]
    public class OrdersController : ControllerBase
    {
        private readonly WineryDbContext _context;
        private readonly IMapper _mapper;
        private readonly XenditService _xenditService;

        public OrdersController(WineryDbContext context, IMapper mapper, XenditService xenditService)
        {
            _context = context;
            _mapper = mapper;
            _xenditService = xenditService;
        }

        private int GetCurrentUserId() =>
            int.Parse(User.FindFirst(ClaimTypes.NameIdentifier)!.Value);

        private bool IsStaffOrAdmin() =>
            User.IsInRole("Admin") || User.IsInRole("Staff");

        // GET: api/v1/Orders/{id}
        [Authorize(Roles = "Customer,Staff,Admin")]
        [HttpGet("{id:int}")]
        public async Task<ActionResult<OrderReadDto>> GetOrder(int id)
        {
            var order = await _context.Orders
                .Include(o => o.User)
                .Include(o => o.OrderItems)
                    .ThenInclude(oi => oi.Product)
                .FirstOrDefaultAsync(o => o.OrderId == id);

            if (order == null)
                return NotFound("Order not found.");

            if (order.UserId != GetCurrentUserId() && !IsStaffOrAdmin())
                return Forbid();

            return Ok(_mapper.Map<OrderReadDto>(order));
        }

        // GET: api/v1/Orders/user/{userId}
        [Authorize(Roles = "Customer,Staff,Admin")]
        [HttpGet("user/{userId:int}")]
        public async Task<ActionResult<IEnumerable<OrderReadDto>>> GetOrdersByUser(int userId)
        {
            if (userId != GetCurrentUserId() && !IsStaffOrAdmin())
                return Forbid();

            var orders = await _context.Orders
                .AsNoTracking()
                .AsSplitQuery()
                .Include(o => o.User)
                .Include(o => o.OrderItems)
                    .ThenInclude(oi => oi.Product)
                .Where(o => o.UserId == userId)
                .OrderByDescending(o => o.OrderDate)
                .ToListAsync();

            return Ok(_mapper.Map<List<OrderReadDto>>(orders));
        }

        // GET: api/v1/Orders/my-orders
        [Authorize(Roles = "Customer,Admin")]
        [HttpGet("my-orders")]
        public async Task<ActionResult<IEnumerable<OrderReadDto>>> GetMyOrders()
        {
            var userId = GetCurrentUserId();

            var orders = await _context.Orders
                .AsNoTracking()
                .AsSplitQuery()
                .Include(o => o.User)
                .Include(o => o.OrderItems)
                    .ThenInclude(oi => oi.Product)
                .Where(o => o.UserId == userId)
                .OrderByDescending(o => o.OrderDate)
                .ToListAsync();

            return Ok(_mapper.Map<List<OrderReadDto>>(orders));
        }

        // POST: api/v1/Orders/checkout
        [Authorize(Roles = "Customer,Admin")]
        [HttpPost("checkout")]
        public async Task<ActionResult<OrderReadDto>> Checkout([FromBody] CheckoutDto dto)
        {
            var userId = GetCurrentUserId();

            using var transaction = await _context.Database.BeginTransactionAsync();
            try
            {
                var cart = await _context.Carts
                    .Include(c => c.CartItems)
                    .FirstOrDefaultAsync(c => c.UserId == userId);

                if (cart == null || !cart.CartItems.Any())
                    return BadRequest("Cart is empty.");

                var productIds = cart.CartItems.Select(ci => ci.ProductId).ToList();
                var wines = await _context.Wines
                    .Where(w => productIds.Contains(w.ProductId))
                    .ToDictionaryAsync(w => w.ProductId);

                foreach (var item in cart.CartItems)
                {
                    if (!wines.TryGetValue(item.ProductId, out var wine) || wine.StockQuantity < item.Quantity)
                        return BadRequest($"Insufficient stock for ProductId {item.ProductId}");
                }

                decimal total = cart.CartItems.Sum(ci => ci.Quantity * wines[ci.ProductId].Price);

                var order = new Order
                {
                    UserId = userId,
                    OrderDate = DateTime.UtcNow,
                    TotalAmount = total,
                    Status = "Pending"
                };

                _context.Orders.Add(order);
                await _context.SaveChangesAsync();

                foreach (var cartItem in cart.CartItems)
                {
                    var wine = wines[cartItem.ProductId];
                    _context.OrderItems.Add(new OrderItem
                    {
                        OrderId = order.OrderId,
                        ProductId = cartItem.ProductId,
                        Quantity = cartItem.Quantity,
                        UnitPrice = wine.Price
                    });

                    wine.StockQuantity -= cartItem.Quantity;
                }

                _context.CartItems.RemoveRange(cart.CartItems);
                cart.UpdatedAt = DateTime.UtcNow;

                await _context.SaveChangesAsync();
                await transaction.CommitAsync();

                await _context.Entry(order).Reference(o => o.User).LoadAsync();
                await _context.Entry(order)
                    .Collection(o => o.OrderItems)
                    .Query()
                    .Include(oi => oi.Product)
                    .LoadAsync();

                return CreatedAtAction(nameof(GetOrder), new { id = order.OrderId }, _mapper.Map<OrderReadDto>(order));
            }
            catch (Exception ex)
            {
                await transaction.RollbackAsync();
                return StatusCode(500, $"Checkout failed: {ex.Message}");
            }
        }

        // POST: api/v1/Orders/{id}/cancel
        [Authorize(Roles = "Customer,Admin")]
        [HttpPost("{id:int}/cancel")]
        public async Task<IActionResult> CancelOrder(int id)
        {
            var currentUserId = GetCurrentUserId();

            var order = await _context.Orders
                .Include(o => o.OrderItems)
                .Include(o => o.Payments)
                .FirstOrDefaultAsync(o => o.OrderId == id);

            if (order == null)
                return NotFound("Order not found.");

            if (order.UserId != currentUserId && !User.IsInRole("Admin"))
                return Forbid();

            if (order.Status != "Pending" && order.Status != "PendingPayment")
                return BadRequest("Only pending or awaiting-payment orders can be cancelled.");

            // Verify no pending Xendit invoice was already paid before cancelling
            var pendingPayments = order.Payments
                .Where(p => p.Status == "Pending" && !string.IsNullOrWhiteSpace(p.ProviderPaymentId))
                .ToList();

            foreach (var payment in pendingPayments)
            {
                var live = await _xenditService.GetInvoiceAsync(payment.ProviderPaymentId!);
                if (live != null && (live.Status == "PAID" || live.Status == "SETTLED"))
                {
                    payment.Status = "Paid";
                    payment.PaidAt = DateTime.UtcNow;
                    payment.PaymentMethod = live.PaymentChannel ?? live.PaymentMethod;
                    order.Status = "Paid";
                    await _context.SaveChangesAsync();
                    return BadRequest("This order has already been paid on Xendit and cannot be cancelled.");
                }
            }

            // Expire active Xendit checkout links so the URL cannot be paid later
            foreach (var payment in pendingPayments)
            {
                await _xenditService.ExpireInvoiceAsync(payment.ProviderPaymentId!);
                payment.Status = "Cancelled";
            }

            order.Status = "Cancelled";

            foreach (var item in order.OrderItems)
            {
                var wine = await _context.Wines.FindAsync(item.ProductId);
                if (wine != null)
                    wine.StockQuantity += item.Quantity;
            }

            await _context.SaveChangesAsync();
            return Ok(new { message = "Order cancelled, payment link expired, and stock restored." });
        }

        // PUT: api/v1/Orders/{id}/status
        [Authorize(Roles = "Staff,Admin")]
        [HttpPut("{id:int}/status")]
        public async Task<IActionResult> UpdateStatus(int id, [FromBody] string status)
        {
            var order = await _context.Orders
                .Include(o => o.OrderItems)
                .FirstOrDefaultAsync(o => o.OrderId == id);

            if (order == null)
                return NotFound("Order not found.");

            if (order == null)
                return NotFound("Order not found.");

            // Block any status change once the order is cancelled or payment-expired
            if (order.Status == "Cancelled" || order.Status == "PaymentExpired")
                return BadRequest("Cannot change the status of a cancelled or payment-expired order.");

            var wasActive = order.Status != "Cancelled" && order.Status != "PaymentExpired";

            var becomingCancelled = status == "Cancelled" || status == "PaymentExpired";



            if (wasActive && becomingCancelled)
            {
                foreach (var item in order.OrderItems)
                {
                    var wine = await _context.Wines.FindAsync(item.ProductId);
                    if (wine != null)
                        wine.StockQuantity += item.Quantity;
                }
            }

            order.Status = status;
            await _context.SaveChangesAsync();

            return NoContent();
        }
    }
}