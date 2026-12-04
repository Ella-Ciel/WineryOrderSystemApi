using AutoMapper;
using AutoMapper.QueryableExtensions;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using WineryOrderSystemAPI.Data;
using WineryOrderSystemAPI.DTOs;
using WineryOrderSystemAPI.Models;

namespace WineryOrderSystemAPI.Controllers
{
    [ApiController]
    [Route("api/[controller]")]
    [Authorize(Roles = "Admin")]
    public class AdminController : ControllerBase
    {
        private readonly WineryDbContext _context;
        private readonly IMapper _mapper;

        private readonly IMemoryCache _cache;

        private const string WinesCacheKey = "wines-all";

        public AdminController(WineryDbContext context, IMapper mapper, IMemoryCache cache)
        {
            _context = context;
            _mapper = mapper;
            _cache = cache;
        }

        // GET: api/admin/customers (See all customers with their ID)
        [HttpGet("customers")]
        public async Task<ActionResult<IEnumerable<AdminCustomerDto>>> GetAllCustomers()
        {
            var customers = await _context.Users
                .ProjectTo<AdminCustomerDto>(_mapper.ConfigurationProvider)
                .ToListAsync();

            return Ok(customers);
        }

        // PUT: api/Admin/users/5/role
        // Body is a number only: 2 = Staff, 3 = Customer
        [HttpPut("users/{id:int}/role")]
        public async Task<ActionResult<AdminCustomerDto>> ChangeUserRole(int id, [FromBody] int roleId)
        {
            if (roleId != 2 && roleId != 3)
                return BadRequest("RoleId must be 2 (Staff) or 3 (Customer).");

            var user = await _context.Users
                .Include(u => u.Role)
                .FirstOrDefaultAsync(u => u.UserId == id);

            if (user == null)
                return NotFound("User not found.");

            var role = await _context.Roles.FindAsync(roleId);
            if (role == null)
                return BadRequest("Role does not exist.");

            user.RoleId = role.RoleId;
            user.Role = role;
            await _context.SaveChangesAsync();

            return Ok(_mapper.Map<AdminCustomerDto>(user));
        }

        // GET: api/admin/orders (Admin view: view all customer orders with full info)
        // GET: api/admin/orders
        [HttpGet("orders")]
        public async Task<ActionResult<IEnumerable<AdminOrderDto>>> GetAllOrders()
        {
            var orders = await _context.Orders
                .AsNoTracking()
                .OrderByDescending(o => o.OrderDate)
                .Select(o => new AdminOrderDto
                {
                    OrderId = o.OrderId,
                    CostumerId = o.UserId,
                    CustomerName = o.User.FullName,
                    CustomerEmail = o.User.Email,
                    CustomerPhone = o.User.Phone,
                    DeliveryAddress = o.User.Address,
                    OrderDate = o.OrderDate,
                    TotalAmount = o.TotalAmount,
                    Status = o.Status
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

        // GET: api/admin/dashboard/metrics
        [HttpGet("dashboard/metrics")]
        public async Task<IActionResult> GetDashboardMetrics()
        {
            var totalWines = await _context.Wines.CountAsync();
            var totalOrders = await _context.Orders.CountAsync();
            var pendingOrders = await _context.Orders.CountAsync(o => o.Status == "Pending");
            var completedOrders = await _context.Orders.CountAsync(o => o.Status == "Completed");
            var lowStock = await _context.Wines.CountAsync(w => w.StockQuantity < 10);

            return Ok(new
            {
                totalWines,
                totalOrders,
                pendingOrders,
                completedOrders,
                lowStock
            });
        }

        // GET: api/admin/orders/5 (Admin view: view specific order with full info)
        [HttpGet("orders/{id}")]
        public async Task<ActionResult<AdminOrderDto>> GetOrderById(int id)
        {
            var order = await _context.Orders
                .Where(o => o.OrderId == id)
                .ProjectTo<AdminOrderDto>(_mapper.ConfigurationProvider)
                .FirstOrDefaultAsync();

            if (order == null) return NotFound("Order not found.");

            return Ok(order);
        }

        // PUT: api/admin/wines/5 (Update or edit product)
        [HttpPut("wines/{id}")]
        public async Task<IActionResult> UpdateWine(int id, [FromBody] CreateWineDto dto)
        {
            var wine = await _context.Wines.FindAsync(id);
            if (wine == null) return NotFound("Wine product not found.");

            _mapper.Map(dto, wine);

            await _context.SaveChangesAsync();
            _cache.Remove(WinesCacheKey);
            return Ok("Wine details updated successfully.");
        }

        // DELETE: api/admin/wines/5 (Delete a product)
        [HttpDelete("wines/{id}")]
        public async Task<IActionResult> DeleteWine(int id)
        {
            var wine = await _context.Wines.FindAsync(id);
            if (wine == null) return NotFound("Wine product not found.");

            _context.Wines.Remove(wine);
            await _context.SaveChangesAsync();
            _cache.Remove(WinesCacheKey);

            return Ok("Wine product deleted successfully.");
        }

        // DELETE: api/admin/customers/5 (Delete customer information)
        [HttpDelete("customers/{id}")]
        public async Task<IActionResult> DeleteCustomer(int id)
        {
            var costumer = await _context.Users.FindAsync(id);
            if (costumer == null) return NotFound("Customer record not found.");

            _context.Users.Remove(costumer);
            await _context.SaveChangesAsync();
            _cache.Remove(WinesCacheKey);

            return Ok("Customer information deleted successfully.");
        }

        // DELETE: api/admin/orders/5 (Delete order)
        [HttpDelete("orders/{id}")]
        public async Task<IActionResult> DeleteOrder(int id)
        {
            var order = await _context.Orders.FindAsync(id);
            if (order == null) return NotFound("Order record not found.");

            _context.Orders.Remove(order);
            await _context.SaveChangesAsync();
            _cache.Remove(WinesCacheKey);

            return Ok("Order deleted by admin.");
        }

        // GET: api/Admin/wines
        [HttpGet("wines")]
        public async Task<ActionResult<IEnumerable<WineDto>>> GetWines()
        {
            var wines = await _context.Wines
                .OrderBy(w => w.WineName)
                .ToListAsync();

            return Ok(_mapper.Map<List<WineDto>>(wines));
        }

        // PUT: api/Admin/wines/5/stock   body: 40
        [HttpPut("wines/{id:int}/stock")]
        public async Task<IActionResult> UpdateStock(int id, [FromBody] int stockQuantity)
        {
            var wine = await _context.Wines.FindAsync(id);
            if (wine == null) return NotFound("Wine not found.");

            wine.StockQuantity = stockQuantity;
            await _context.SaveChangesAsync();
            _cache.Remove(WinesCacheKey);

            return Ok(_mapper.Map<WineDto>(wine));
        }

        // PUT: api/Admin/orders/5/status   body: "Processing"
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

        // GET: api/Admin/payments
        [HttpGet("payments")]
        public async Task<ActionResult<IEnumerable<PaymentReadDto>>> GetPayments()
        {
            var payments = await _context.Payments
                .OrderByDescending(p => p.CreatedAt)
                .ToListAsync();

            return Ok(_mapper.Map<List<PaymentReadDto>>(payments));
        }

        // PUT: api/Admin/payments/5/verify   body: "Paid"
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

        // GET: api/Admin/faqs
        [HttpGet("faqs")]
        public async Task<IActionResult> GetFaqs()
        {
            var faqs = await _context.Faqs.ToListAsync();
            return Ok(faqs);
        }

        // POST: api/Admin/faqs
        [HttpPost("faqs")]
        public async Task<IActionResult> AddFaq([FromBody] FaqCreateDto dto)
        {
            var faq = _mapper.Map<Faq>(dto);
            _context.Faqs.Add(faq);
            await _context.SaveChangesAsync();

            return Ok(new { message = "FAQ added.", faq.FaqId });
        }

        // DELETE: api/Admin/faqs/5
        [HttpDelete("faqs/{id:int}")]
        public async Task<IActionResult> DeleteFaq(int id)
        {
            var faq = await _context.Faqs.FindAsync(id);
            if (faq == null) return NotFound("FAQ not found.");

            _context.Faqs.Remove(faq);
            await _context.SaveChangesAsync();
            _cache.Remove(WinesCacheKey);

            return Ok("FAQ deleted.");
        }
    }
}