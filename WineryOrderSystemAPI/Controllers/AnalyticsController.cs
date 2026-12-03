using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using WineryOrderSystemAPI.Data;
using WineryOrderSystemAPI.DTOs;
using WineryOrderSystemAPI.Models;

namespace WineryOrderSystemAPI.Controllers
{
    [Authorize(Roles = "Admin,Staff")]
    [Route("api/[controller]")]
    [ApiController]
    public class AnalyticsController : ControllerBase
    {
        private readonly WineryReadDbContext _readContext;

        public AnalyticsController(WineryReadDbContext readContext)
        {
            _readContext = readContext;
        }

        private IQueryable<FactSale> FilteredSales() =>
            _readContext.FactSales.Where(f =>
                f.TimeKeyNavigation.Year.HasValue &&
                f.TimeKeyNavigation.Year.Value != 2024 &&
                f.TimeKeyNavigation.Year.Value != 2025);

        // GET: api/Analytics/sales-report
        [HttpGet("sales-report")]
        public async Task<ActionResult<IEnumerable<TopSellingWineDto>>> GetSalesReport()
        {
            var report = await FilteredSales()
                .Include(f => f.WineKeyNavigation)
                .GroupBy(f => f.WineKeyNavigation.WineName)
                .Select(g => new TopSellingWineDto
                {
                    WineName = g.Key ?? "Unknown",
                    TotalQuantitySold = g.Sum(x => x.QuantitySold),
                    TotalRevenue = g.Sum(x => x.TotalRevenue)
                })
                .OrderByDescending(x => x.TotalRevenue)
                .ToListAsync();

            return Ok(report);
        }

        // GET: api/Analytics/sales-by-category
        [HttpGet("sales-by-category")]
        public async Task<ActionResult<IEnumerable<SalesByCategoryDto>>> GetSalesByCategory()
        {
            var report = await FilteredSales()
                .Include(f => f.WineKeyNavigation)
                .GroupBy(f => f.WineKeyNavigation.Category)
                .Select(g => new SalesByCategoryDto
                {
                    Category = g.Key ?? "Uncategorized",
                    TotalRevenue = g.Sum(x => x.TotalRevenue),
                    TotalQuantitySold = g.Sum(x => x.QuantitySold)
                })
                .OrderByDescending(x => x.TotalRevenue)
                .ToListAsync();

            return Ok(report);
        }

        // GET: api/Analytics/monthly-sales
        [HttpGet("monthly-sales")]
        public async Task<ActionResult<IEnumerable<MonthlySalesDto>>> GetMonthlySales()
        {
            var report = await FilteredSales()
                .Include(f => f.TimeKeyNavigation)
                .GroupBy(f => new { f.TimeKeyNavigation.Year, f.TimeKeyNavigation.Month })
                .Select(g => new MonthlySalesDto
                {
                    Year = g.Key.Year ?? 0,
                    Month = g.Key.Month ?? 0,
                    TotalRevenue = g.Sum(x => x.TotalRevenue),
                    TotalQuantitySold = g.Sum(x => x.QuantitySold),
                    OrderCount = g.Count()
                })
                .OrderBy(x => x.Year)
                .ThenBy(x => x.Month)
                .ToListAsync();

            return Ok(report);
        }
    }
}