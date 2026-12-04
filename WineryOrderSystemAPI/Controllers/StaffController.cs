using AutoMapper;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using WineryOrderSystemAPI.Data;
using WineryOrderSystemAPI.DTOs;

namespace WineryOrderSystemAPI.Controllers
{
    [Authorize(Roles = "Staff,Admin")]
    [ApiController]
    [Route("api/[controller]")]
    public class StaffController : ControllerBase
    {
        private readonly WineryDbContext _context;
        private readonly IMapper _mapper;

        private readonly IMemoryCache _cache;

        private const string WinesCacheKey = "wines-all";

        public StaffController(WineryDbContext context, IMapper mapper, IMemoryCache cache)
        {
            _context = context;
            _mapper = mapper;
            _cache = cache;
        }

        // GET: api/Staff/orders
        [HttpGet("orders")]
        public async Task<ActionResult<IEnumerable<OrderReadDto>>> GetOrders()
        {
            var orders = await _context.Orders
                .AsNoTracking()
                .OrderByDescending(o => o.OrderDate)
                .Select(o => new OrderReadDto
                {
                    OrderId = o.OrderId,
                    UserId = o.UserId,
                    CustomerName = o.User.FullName,
                    OrderDate = o.OrderDate,
                    Status = o.Status,
                    TotalAmount = o.TotalAmount
                })
                .ToListAsync();

            var items = await _context.OrderItems
                .AsNoTracking()
                .Select(i => new
                {
                    i.OrderId,
                    Item = new OrderItemReadDto
                    {
                        ProductId = i.ProductId,
                        WineName = i.Product.WineName,
                        Quantity = i.Quantity,
                        UnitPrice = i.UnitPrice
                    }
                })
                .ToListAsync();

            var itemsByOrder = items
                .GroupBy(x => x.OrderId)
                .ToDictionary(g => g.Key, g => g.Select(x => x.Item).ToList());

            foreach (var order in orders)
            {
                if (itemsByOrder.TryGetValue(order.OrderId, out var lines))
                    order.Items = lines;
            }

            return Ok(orders);
        }

        // PUT: api/Staff/orders/5/status   body: "Processing"
        [HttpPut("orders/{id:int}/status")]
        public async Task<IActionResult> UpdateOrderStatus(int id, [FromBody] string status)
        {
            var order = await _context.Orders.FindAsync(id);
            if (order == null) return NotFound("Order not found.");

            if (order.Status == "Cancelled" || order.Status == "PaymentExpired")
                return BadRequest("Cannot change the status of a cancelled or payment-expired order.");

            order.Status = status;
            await _context.SaveChangesAsync();
            _cache.Remove(WinesCacheKey);
            return Ok(new { order.OrderId, order.Status });
        }

        // GET: api/Staff/payments
        [HttpGet("payments")]
        public async Task<ActionResult<IEnumerable<PaymentReadDto>>> GetPayments()
        {
            var payments = await _context.Payments
                .OrderByDescending(p => p.CreatedAt)
                .ToListAsync();

            return Ok(_mapper.Map<List<PaymentReadDto>>(payments));
        }

        // PUT: api/Staff/payments/5/verify   body: "Paid"
        [HttpPut("payments/{id:int}/verify")]
        public async Task<IActionResult> VerifyPayment(int id, [FromBody] string status)
        {
            var payment = await _context.Payments
                .Include(p => p.Order)
                .FirstOrDefaultAsync(p => p.PaymentId == id);

            if (payment == null) return NotFound("Payment not found.");

            payment.Status = status;
            if (status == "Paid")
            {
                payment.PaidAt = DateTime.UtcNow;
                if (payment.Order != null)
                    payment.Order.Status = "Paid";
            }

            await _context.SaveChangesAsync();
            _cache.Remove(WinesCacheKey);
            return Ok(_mapper.Map<PaymentReadDto>(payment));
        }

        // PUT: api/Staff/inventory/5   body: 40
        [HttpPut("inventory/{productId:int}")]
        public async Task<IActionResult> UpdateStock(int productId, [FromBody] int stockQuantity)
        {
            var wine = await _context.Wines.FindAsync(productId);
            if (wine == null) return NotFound("Wine not found.");

            wine.StockQuantity = stockQuantity;
            await _context.SaveChangesAsync();
            _cache.Remove(WinesCacheKey);
            return Ok(_mapper.Map<WineDto>(wine));
        }
    }
}