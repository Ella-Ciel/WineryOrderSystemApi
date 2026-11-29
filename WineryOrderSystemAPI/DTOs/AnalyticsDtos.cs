namespace WineryOrderSystemAPI.DTOs
{
    public class TopSellingWineDto
    {
        public string WineName { get; set; } = string.Empty;
        public int TotalQuantitySold { get; set; }
        public decimal TotalRevenue { get; set; }
    }

    public class SalesByCategoryDto
    {
        public string Category { get; set; } = string.Empty;
        public decimal TotalRevenue { get; set; }
        public int TotalQuantitySold { get; set; }
    }

    public class MonthlySalesDto
    {
        public int Year { get; set; }
        public int Month { get; set; }
        public decimal TotalRevenue { get; set; }
        public int TotalQuantitySold { get; set; }
        public int OrderCount { get; set; }
    }
}