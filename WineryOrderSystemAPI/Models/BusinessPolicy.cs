namespace WineryOrderSystemAPI.Models;

public partial class BusinessPolicy
{
    public int PolicyId { get; set; }
    public string Topic { get; set; } = null!;
    public string Content { get; set; } = null!;
}