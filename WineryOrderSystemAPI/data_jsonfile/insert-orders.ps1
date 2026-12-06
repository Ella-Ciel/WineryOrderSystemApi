$ErrorActionPreference = 'Stop'

$jsonPath = 'C:\Users\Persia\Downloads\orders-oct-nov.json'
$connectionString = 'Server=LAPTOP-E3QFUDTV\SQLEXPRESS;Database=WineryDb;Trusted_Connection=True;TrustServerCertificate=True;'

if (-not (Test-Path -LiteralPath $jsonPath)) {
    Write-Host "File not found: $jsonPath"
    Write-Host 'Move orders-oct-nov.json into Downloads, or change $jsonPath at the top of this script.'
    exit 1
}

$orders = Get-Content -LiteralPath $jsonPath -Raw -Encoding UTF8 | ConvertFrom-Json
if ($orders -isnot [System.Array]) {
    $orders = @($orders)
}

Add-Type -AssemblyName System.Data
$connection = New-Object System.Data.SqlClient.SqlConnection $connectionString
$connection.Open()

$findUser = $connection.CreateCommand()
$findUser.CommandText = 'SELECT UserId FROM Users WHERE Email = @Email'
$null = $findUser.Parameters.Add('@Email', [System.Data.SqlDbType]::VarChar, 100)

$insertOrder = $connection.CreateCommand()
$insertOrder.CommandText = @"
INSERT INTO Orders (UserId, OrderDate, TotalAmount, Status)
OUTPUT INSERTED.OrderId
VALUES (@UserId, @OrderDate, @TotalAmount, @Status);
"@
$null = $insertOrder.Parameters.Add('@UserId', [System.Data.SqlDbType]::Int)
$null = $insertOrder.Parameters.Add('@OrderDate', [System.Data.SqlDbType]::DateTime)
$null = $insertOrder.Parameters.Add('@TotalAmount', [System.Data.SqlDbType]::Decimal)
$insertOrder.Parameters['@TotalAmount'].Precision = 18
$insertOrder.Parameters['@TotalAmount'].Scale = 2
$null = $insertOrder.Parameters.Add('@Status', [System.Data.SqlDbType]::NVarChar, 50)

$insertItem = $connection.CreateCommand()
$insertItem.CommandText = @"
INSERT INTO OrderItems (OrderId, ProductId, Quantity, UnitPrice)
VALUES (@OrderId, @ProductId, @Quantity, @UnitPrice);
"@
$null = $insertItem.Parameters.Add('@OrderId', [System.Data.SqlDbType]::Int)
$null = $insertItem.Parameters.Add('@ProductId', [System.Data.SqlDbType]::Int)
$null = $insertItem.Parameters.Add('@Quantity', [System.Data.SqlDbType]::Int)
$null = $insertItem.Parameters.Add('@UnitPrice', [System.Data.SqlDbType]::Decimal)
$insertItem.Parameters['@UnitPrice'].Precision = 18
$insertItem.Parameters['@UnitPrice'].Scale = 2

$inserted = 0
$skipped = 0
$failed = 0
$index = 0

foreach ($order in $orders) {
    $index++
    $email = [string]$order.email
    $findUser.Parameters['@Email'].Value = $email
    $userIdObj = $findUser.ExecuteScalar()

    if ($null -eq $userIdObj -or $userIdObj -is [System.DBNull]) {
        $skipped++
        Write-Host "SKIP  no user for $email"
        continue
    }

    $tx = $connection.BeginTransaction()
    $insertOrder.Transaction = $tx
    $insertItem.Transaction = $tx

    try {
        $insertOrder.Parameters['@UserId'].Value = [int]$userIdObj
        $insertOrder.Parameters['@OrderDate'].Value = [datetime]$order.orderDate
        $insertOrder.Parameters['@TotalAmount'].Value = [decimal]$order.totalAmount
        $insertOrder.Parameters['@Status'].Value = [string]$order.status
        $newOrderId = [int]$insertOrder.ExecuteScalar()

        foreach ($item in @($order.items)) {
            $insertItem.Parameters['@OrderId'].Value = $newOrderId
            $insertItem.Parameters['@ProductId'].Value = [int]$item.productId
            $insertItem.Parameters['@Quantity'].Value = [int]$item.quantity
            $insertItem.Parameters['@UnitPrice'].Value = [decimal]$item.unitPrice
            $rows = $insertItem.ExecuteNonQuery()
            if ($rows -lt 1) {
                throw "Order item was not inserted for $email"
            }
        }

        $tx.Commit()
        $inserted++
    }
    catch {
        $tx.Rollback()
        $failed++
        Write-Host "FAIL  $email  $($_.Exception.Message)"
    }

    if (($index % 200) -eq 0) {
        Write-Host "Progress $index / $($orders.Count)   inserted=$inserted skipped=$skipped failed=$failed"
    }
}

$connection.Close()
Write-Host ''
Write-Host "Done. Inserted=$inserted  Skipped=$skipped  Failed=$failed"
Write-Host 'Run this script only once. Running it again creates a second order for every customer.'
