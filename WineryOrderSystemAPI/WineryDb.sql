------CREATE DATABASE WineryDb;

Use WineryDb;
Use WineryDb_Replica;

------ Roles: User and Admin
----CREATE TABLE Roles (
----    RoleId INT IDENTITY(1,1) PRIMARY KEY,
----    RoleName VARCHAR(15) NOT NULL UNIQUE
----);

------ Users Information
----CREATE TABLE Users (
----    UserId INT IDENTITY(1,1) PRIMARY KEY,
----    FullName VARCHAR(100) NOT NULL,
----    Email VARCHAR(50) NOT NULL UNIQUE,
----    Phone VARCHAR(13) NULL,
----    Address VARCHAR(255) NULL,
----    CreatedAt DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
----    RoleId INT NOT NULL CONSTRAINT FK_Users_Roles FOREIGN KEY REFERENCES Roles(RoleId) ON DELETE CASCADE
----);

------ Wines
----CREATE TABLE Wines (
----    ProductId INT IDENTITY(1,1) PRIMARY KEY,
----    WineName VARCHAR(100) NOT NULL,
----    Description VARCHAR(500) NULL,
----    Price DECIMAL(18,2) NOT NULL,
----    StockQuantity INT NOT NULL DEFAULT 0,
----    Category NVARCHAR(50) NULL,
----    CreatedAt DATETIME DEFAULT GETDATE()
----);

------ Orders
----CREATE TABLE Orders (
----    OrderId INT IDENTITY(1,1) PRIMARY KEY,
----    UserId INT NOT NULL CONSTRAINT FK_Orders_Users FOREIGN KEY REFERENCES Users(UserId) ON DELETE CASCADE,
----    OrderDate DATETIME DEFAULT GETDATE(),
----    TotalAmount DECIMAL(18,2) NOT NULL,
----    Status NVARCHAR(50) NOT NULL DEFAULT 'Pending'
----);

------ Order Items
----CREATE TABLE OrderItems (
----    OrderItemId INT IDENTITY(1,1) PRIMARY KEY,
----    OrderId INT NOT NULL CONSTRAINT FK_OrderItems_Orders FOREIGN KEY REFERENCES Orders(OrderId) ON DELETE CASCADE,
----    ProductId INT NOT NULL CONSTRAINT FK_OrderItems_Wines FOREIGN KEY REFERENCES Wines(ProductId),
----    Quantity INT NOT NULL,
----    UnitPrice DECIMAL(18,2) NOT NULL
----);

------ Seed initial Roles
----INSERT INTO Roles (RoleName) VALUES ('Admin'), ('Customer');

INSERT INTO Roles (RoleName) VALUES ('Staff');
select * from roles

select * from users;
select * from wines;

SELECT 
    u.UserId,
    u.FullName,
    r.RoleName
FROM Users u
INNER JOIN Roles r
    ON u.RoleId = r.RoleId;

UPDATE Roles
SET RoleName = 'TemporaryRole'
WHERE RoleId = 2;

UPDATE Roles
SET RoleName = 'Customer'
WHERE RoleId = 3;

UPDATE Roles
SET RoleName = 'Staff'
WHERE RoleId = 2;

UPDATE Users
SET RoleId = 3
WHERE RoleId = 2;

----select * from roles;
----select * from Users;
----select * from Wines;
----select * from Orders;
----select * from OrderItems;

------ 2. Seed Users (5 Customers: RoleId = 2, 3 Admins: RoleId = 1)
----INSERT INTO Users (FullName, Email, Phone, Address, RoleId) VALUES 
----('Natsu Dragneel', 'natsu.dragneel@fairytail.guild', '09171234561', 'Magnolia Town, Fiore', 2),
----('Lucy Heartfilia', 'lucy.heartfilia@fairytail.guild', '09171234562', 'Lucy Apartment, Magnolia', 2),
----('Gray Fullbuster', 'gray.fullbuster@fairytail.guild', '09171234563', 'Ice Village, Fiore', 2),
----('Wendy Marvell', 'wendy.marvell@fairytail.guild', '09171234564', 'Cait Shelter, Fiore', 2),
----('Erza Scarlet', 'erza.scarlet@fairytail.guild', '09171234566', 'Fairy Hills Dorm, Magnolia', 1),
----('Makarov Dreyar', 'makarov.dreyar@fairytail.guild', '09171234567', 'Guild Master Hall, Magnolia', 1),
----('Mirajane Strauss', 'mirajane.strauss@fairytail.guild', '09171234568', 'Fairy Tail Bar, Magnolia', 1);
----GO

INSERT INTO Users (FullName, Email, Phone, Address, RoleId) VALUES
('Jellal Fernandes', 'Jellal_f@gmail.com', '09471334521', 'Magnolia Town, Fiore', 2);

DELETE FROM Users WHERE UserId = 36; --35, 36;

ALTER TABLE Users
DROP CONSTRAINT DF_Users_RoleId;

ALTER TABLE Users
ADD CONSTRAINT DF_Users_RoleId
DEFAULT 3 FOR RoleId;

SELECT
    dc.name AS ConstraintName,
    OBJECT_NAME(dc.parent_object_id) AS TableName,
    c.name AS ColumnName,
    dc.definition AS DefaultValue
FROM sys.default_constraints dc
INNER JOIN sys.columns c
    ON dc.parent_object_id = c.object_id
    AND dc.parent_column_id = c.column_id
WHERE OBJECT_NAME(dc.parent_object_id) = 'Users'
AND c.name = 'RoleId';


------ 3. Seed Wines
----INSERT INTO Wines (WineName, Description, Price, StockQuantity, Category) VALUES 
----('Penfolds Grange Shiraz', 'Iconic Australian full-bodied red wine with notes of dark berries, chocolate, and spice.', 38000.00, 10, 'Red Wine'),
----('Cloudy Bay Sauvignon Blanc', 'Famous New Zealand white wine with vibrant lime, passionfruit, and crisp acidity.', 2400.00, 45, 'White Wine'),
----('Dom Pérignon Vintage Champagne', 'Prestigious French vintage champagne with delicate notes of brioche, citrus, and minerality.', 15500.00, 15, 'Sparkling Wine'),
----('Whispering Angel Rosé', 'Classic Côtes de Provence rosé with subtle strawberry, peach, and floral notes.', 1850.00, 60, 'Rosé Wine'),
----('Robert Mondavi Cabernet Sauvignon', 'Rich Napa Valley red wine with flavors of black currant, plum, oak, and cedar.', 3200.00, 30, 'Red Wine');
----GO

------ 4. Seed Orders
----INSERT INTO Orders (UserId, TotalAmount, Status) VALUES 
----(1, 6400.00, 'Completed'),   -- Natsu: 2x Robert Mondavi Cabernet Sauvignon
----(2, 4250.00, 'Pending'),     -- Lucy: 1x Cloudy Bay + 1x Whispering Angel
----(3, 15500.00, 'Processing'),  -- Gray: 1x Dom Pérignon Vintage Champagne
----(4, 2400.00, 'Completed'),   -- Wendy: 1x Cloudy Bay Sauvignon Blanc
----(5, 38000.00, 'Completed');  -- Juvia: 1x Penfolds Grange Shiraz
----GO

------ 5. Seed OrderItems
----INSERT INTO OrderItems (OrderId, ProductId, Quantity, UnitPrice) VALUES 
------ Order 1 (Natsu)
----(1, 5, 2, 3200.00),

------ Order 2 (Lucy)
----(2, 2, 1, 2400.00),
----(2, 4, 1, 1850.00),

------ Order 3 (Gray)
----(3, 3, 1, 15500.00),

------ Order 4 (Wendy)
----(4, 2, 1, 2400.00),

------ Order 5 (Juvia)
----(5, 1, 1, 38000.00);
----GO


----USE WineryDb;

------ Customers and Admins require secure credential storage.
----ALTER TABLE Users ADD PasswordHash VARCHAR(255) NOT NULL DEFAULT '';

----ALTER TABLE Users ADD PasswordSalt VARCHAR(255) NOT NULL DEFAULT '';

----ALTER TABLE Users ADD CONSTRAINT DF_Users_RoleId DEFAULT 2 FOR RoleId;

------ AI FAQ Chatbot Tables
----CREATE TABLE FAQs (
----    FaqId INT IDENTITY(1,1) PRIMARY KEY,
----    Question NVARCHAR(255) NOT NULL,
----    Answer NVARCHAR(MAX) NOT NULL
----);

----CREATE TABLE ChatSessions (
----    SessionId INT IDENTITY(1,1) PRIMARY KEY,
----    UserId INT NOT NULL CONSTRAINT FK_ChatSessions_Users FOREIGN KEY REFERENCES Users(UserId) ON DELETE CASCADE,
----    StartedAt DATETIME DEFAULT GETDATE()
----);

CREATE TABLE BusinessPolicies (
    PolicyId INT IDENTITY(1,1) PRIMARY KEY,
    Topic VARCHAR(80) NOT NULL,
    Content NVARCHAR(2000) NOT NULL
);

INSERT INTO BusinessPolicies (Topic, Content) VALUES
('Delivery', 'Metro Manila 2–3 business days. Provincial Luzon 3–4 days. Visayas and Mindanao 4–6 days. Delivery is complimentary.'),
('Payment', 'Customers pay through Xendit using GCash, Maya, Visa or Mastercard, BPI, or UnionBank. The payment link expires in 15 minutes.'),
('Orders', 'Statuses are Pending, PendingPayment, Paid, Processing, Shipped, Completed, Cancelled, and PaymentExpired. Customers can cancel only before the order is paid.'),
('Roles', 'Customer browses and orders. Staff updates order status and stock. Admin manages users, roles, wines, and FAQs.'),
('Returns', 'Unopened bottles can be reported within 48 hours of delivery if damaged. Opened bottles are not returned.'),
('Age', 'Customers must be 18 years old or older to register and buy wine. The system does not sell to minors.'),
('Catalog', 'The catalog shows the wine name, category, price in Philippine pesos, and live stock. A bottle with zero stock cannot be added to the basket.'),
('Basket', 'A signed-in customer has one basket. Adding the same wine again increases the quantity. The basket is cleared after a successful checkout.'),
('Checkout', 'Checkout needs a full name, phone number, and delivery address. The order is created as PendingPayment, then the customer is sent to the selected Xendit channel.'),
('Payment failure', 'If the Xendit link expires or the payment fails, the order becomes PaymentExpired. The customer can open My Orders and start payment again.'),
('Cancellation', 'A customer may cancel only while the status is Pending or PendingPayment. Paid, Processing, Shipped, and Completed orders cannot be cancelled by the customer. Staff or Admin can cancel and the stock is restored.'),
('Tracking', 'Customers see their own orders under My Orders. Staff and Admin see all orders and can move the status from Paid to Processing, Shipped, and Completed.'),
('Stock', 'Staff can adjust the stock quantity. Admin can add, edit, and delete wines. A sale reduces stock when the order is placed.'),
('Gift', 'An order of at least ₱3,000 includes complimentary gift wrapping.'),
('Account', 'Registration creates a Customer account. Admin can later change that user to Staff. Customers can update their name, phone, and address from the profile page.'),
('Support', 'The chatbot answers questions about wines, stock, prices, orders, payment, delivery, and these policies. It does not answer questions that are not about the winery system.');

--use WineryDb;
--select * from ChatSessions
--select * from ChatMessages;

----CREATE TABLE ChatMessages (
----    MessageId INT IDENTITY(1,1) PRIMARY KEY,
----    SessionId INT NOT NULL CONSTRAINT FK_ChatMessages_ChatSessions FOREIGN KEY REFERENCES ChatSessions(SessionId) ON DELETE CASCADE,
----    MessageText NVARCHAR(MAX) NOT NULL,
----    IsBot BIT NOT NULL, -- 0 for User, 1 for AI Bot
----    SentAt DATETIME DEFAULT GETDATE()
----);

------CREATE DATABASE WineryDb_Replica
----USE WineryDb_Replica;

----CREATE TABLE Dim_Wine (
----    WineKey INT IDENTITY(1,1) PRIMARY KEY,
----    ProductId INT,
----    WineName VARCHAR(100),
----    Category NVARCHAR(50)
----);

----CREATE TABLE Dim_Customer (
----    CustomerKey INT IDENTITY(1,1) PRIMARY KEY,
----    UserId INT,
----    FullName VARCHAR(100),
----    Address VARCHAR(255)
----);

----CREATE TABLE Dim_Time (
----    TimeKey INT IDENTITY(1,1) PRIMARY KEY,
----    Date DATETIME,
----    Month INT,
----    Quarter INT,
----    Year INT
----);

----CREATE TABLE Fact_Sales (
----    SalesId INT IDENTITY(1,1) PRIMARY KEY,
----    WineKey INT NOT NULL FOREIGN KEY REFERENCES Dim_Wine(WineKey),
----    CustomerKey INT NOT NULL FOREIGN KEY REFERENCES Dim_Customer(CustomerKey),
----    TimeKey INT NOT NULL FOREIGN KEY REFERENCES Dim_Time(TimeKey),
----    QuantitySold INT NOT NULL,
----    TotalRevenue DECIMAL(18,2) NOT NULL
----);
----GO

--USE WineryDb_Replica;
---- 2. Clone schema and current data from Primary
--SELECT * INTO WineryDb_Replica.dbo.Roles FROM WineryDb.dbo.Roles;
--SELECT * INTO WineryDb_Replica.dbo.Users FROM WineryDb.dbo.Users;
--SELECT * INTO WineryDb_Replica.dbo.Wines FROM WineryDb.dbo.Wines;
--SELECT * INTO WineryDb_Replica.dbo.Orders FROM WineryDb.dbo.Orders;
--SELECT * INTO WineryDb_Replica.dbo.OrderItems FROM WineryDb.dbo.OrderItems;

--USE WineryDb_Replica;
--GO

---- Verify table existence in Replica
--SELECT TABLE_NAME 
--FROM INFORMATION_SCHEMA.TABLES 
--WHERE TABLE_TYPE = 'BASE TABLE';

--select * from faqs

--INSERT INTO FAQs (Question, Answer) VALUES
--('What is the price range of your wines?', 'Our wines range from ₱1,850.00 for our Whispering Angel Rosé up to ₱38,000.00 for our premium Penfolds Grange Shiraz.'),
--('How long is the shelf life of unopened wine?', 'Unopened red wines generally last 2–3 years beyond the printed expiration date, white wines 1–2 years, and fine vintage champagnes/reds can age gracefully for 10–20+ years when stored in a cool, dark environment.'),
--('How can I check if a wine is in stock?', 'You can browse our online catalog under the /api/Wines/catalog endpoint to view real-time stock quantities for every bottle.'),
--('Do you offer delivery to my address?', 'Yes! We deliver across Metro Manila and surrounding provinces. Standard delivery takes 2 to 4 business days.'),
--('How should I store wine after opening?', 'Once opened, recork the bottle tightly and store red wines in a cool place for 3–5 days. White, rosé, and sparkling wines should be refrigerated and consumed within 1–3 days.');


-- 1. SHOPPING CART
--CREATE TABLE Carts (
--    CartId INT IDENTITY(1,1) PRIMARY KEY,
--    UserId INT NOT NULL,
--    CreatedAt DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
--    UpdatedAt DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
--    CONSTRAINT FK_Carts_Users
--        FOREIGN KEY (UserId)
--        REFERENCES Users(UserId)
--        ON DELETE CASCADE
--);

--CREATE TABLE CartItems (
--    CartItemId INT IDENTITY(1,1) PRIMARY KEY,
--    CartId INT NOT NULL,
--    ProductId INT NOT NULL,                     -- Links to Wines
--    Quantity INT NOT NULL CHECK (Quantity > 0),
--    UnitPrice DECIMAL(18,2) NOT NULL,           -- Price snapshot when added
--    AddedAt DATETIME2 NOT NULL DEFAULT GETUTCDATE(),

--    CONSTRAINT FK_CartItems_Carts
--        FOREIGN KEY (CartId)
--        REFERENCES Carts(CartId)
--        ON DELETE CASCADE,

--    CONSTRAINT FK_CartItems_Wines
--        FOREIGN KEY (ProductId)
--        REFERENCES Wines(ProductId),

--    CONSTRAINT UQ_CartItems_Cart_Product
--        UNIQUE (CartId, ProductId)              -- One line per wine in a cart
--);

---- 2. PAYMENTS (for Xendit)
--CREATE TABLE Payments (
--    PaymentId INT IDENTITY(1,1) PRIMARY KEY,
--    OrderId INT NOT NULL,                       -- Matches your Orders.OrderId (INT)
--    PaymentProvider NVARCHAR(50) NOT NULL,      -- 'Xendit'
--    ProviderPaymentId NVARCHAR(100) NULL,      -- Xendit Invoice ID
--    Amount DECIMAL(18,2) NOT NULL,
--    Currency NVARCHAR(3) NOT NULL DEFAULT 'PHP',
--    Status NVARCHAR(30) NOT NULL,              -- Pending, Paid, Failed, Expired
--    PaymentMethod NVARCHAR(50) NULL,           -- GCASH, CARDS, etc.
--    PaidAt DATETIME2 NULL,
--    CreatedAt DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
--    RawResponse NVARCHAR(MAX) NULL,            -- Full webhook payload

--    CONSTRAINT FK_Payments_Orders
--        FOREIGN KEY (OrderId)
--        REFERENCES Orders(OrderId)
--);

--CREATE INDEX IX_Payments_OrderId ON Payments(OrderId);
--CREATE INDEX IX_Payments_ProviderPaymentId ON Payments(ProviderPaymentId);

---- 3. AUDIT LOGS
--CREATE TABLE AuditLogs (
--    AuditLogId BIGINT IDENTITY(1,1) PRIMARY KEY,
--    UserId INT NULL,                          -- Who did the action
--    Action NVARCHAR(100) NOT NULL,            -- OrderCreated, PaymentSuccess, CartUpdated, Login, etc.
--    EntityName NVARCHAR(50) NULL,            -- Order, Cart, Payment, User, Wine
--    EntityId NVARCHAR(50) NULL,              -- ID of the affected record
--    OldValues NVARCHAR(MAX) NULL,           -- JSON (previous state)
--    NewValues NVARCHAR(MAX) NULL,           -- JSON (new state)
--    IpAddress NVARCHAR(45) NULL,
--    UserAgent NVARCHAR(500) NULL,
--    CreatedAt DATETIME2 NOT NULL DEFAULT GETUTCDATE()
--);

--CREATE INDEX IX_AuditLogs_UserId ON AuditLogs(UserId);
--CREATE INDEX IX_AuditLogs_Action ON AuditLogs(Action);
--CREATE INDEX IX_AuditLogs_CreatedAt ON AuditLogs(CreatedAt DESC);
--CREATE INDEX IX_AuditLogs_Entity ON AuditLogs(EntityName, EntityId);

USE WineryDb;

--SELECT * FROM Users;

--UPDATE Users
--SET RoleId = 1
--WHERE Email = 'mavis@gmail.com'; --p.w: mavis123

UPDATE Users
SET RoleId = 1
WHERE Email = 'makarov@gmail.com'; --p.w: makarov123

--ALTER TABLE Wines
--ADD ImageUrl VARCHAR(500) NULL;

select * from orders where userid = 230;
select * from users where email = 'renji.yomo@wattpad.ph';

SELECT COLUMN_NAME, DATA_TYPE, IS_NULLABLE
FROM INFORMATION_SCHEMA.COLUMNS
WHERE TABLE_NAME = 'wines';

ALTER TABLE wines
DROP COLUMN ImageUrl;

SELECT COUNT(*) AS TotalRows
FROM Wines;

SELECT COUNT(*) AS TotalRows
FROM OrderItems;

SELECT COUNT(*) AS TotalRows
FROM Orders;

SELECT COUNT(*) AS TotalRows
FROM FAQS;

SELECT COUNT(*) AS TotalRows
FROM Users;

select * from wines;

USE WineryDb;

USE WineryDb;

UPDATE Wines
SET WineName = 'Dog Point Section 94 Sauvignon Blanc',
    Description = 'Marlborough white wine with ripe citrus, passionfruit, and a dry mineral finish.'
WHERE ProductId = 108;

UPDATE Wines
SET WineName = 'Chateau d''Esclans Garrus Rose 2021',
    Description = 'Pale Provence rose with wild strawberry, citrus zest, and a clean saline finish.'
WHERE ProductId = 408;

UPDATE Wines
SET WineName = 'Henschke Hill of Grace Shiraz',
    Description = 'Australian single-vineyard shiraz with dark plum, mocha, spice, and firm tannins.'
WHERE ProductId = 7;

UPDATE Wines
SET WineName = 'Shafer Hillside Select Cabernet Sauvignon',
    Description = 'Napa Valley cabernet with black currant, cocoa, cedar, and a long oak finish.'
WHERE ProductId = 8;

USE WineryDb;

SELECT WineName, COUNT(*) AS Copies
FROM Wines
GROUP BY WineName
HAVING COUNT(*) > 1
ORDER BY Copies DESC, WineName;

SELECT ProductId, WineName, Category, Price, StockQuantity
FROM Wines
WHERE WineName IN (
    SELECT WineName
    FROM Wines
    GROUP BY WineName
    HAVING COUNT(*) > 1
)
ORDER BY WineName, ProductId;

SELECT ProductId, COUNT(*) AS OrderLines
FROM OrderItems
WHERE ProductId IN (2)
GROUP BY ProductId;

-- Warehouse
USE WineryDb_Replica;

DELETE FROM Fact_Sales;
DELETE FROM Dim_Wine;
DELETE FROM Dim_Customer;
DELETE FROM Dim_Time;

-- Populate Wine Dimension (copying product details from Wines table)
INSERT INTO Dim_Wine (ProductId, WineName, Category)
SELECT ProductId, WineName, Category
FROM WineryDb.dbo.Wines;

-- Populate Customer Dimension
INSERT INTO Dim_Customer (UserId, FullName, Address)
SELECT UserId, FullName, Address
FROM WineryDb.dbo.Users;

-- Populate Time Dimension
INSERT INTO Dim_Time ([Date], [Month], Quarter, [Year])
SELECT DISTINCT
    CAST(o.OrderDate AS DATE),
    MONTH(o.OrderDate),
    DATEPART(QUARTER, o.OrderDate),
    YEAR(o.OrderDate)
FROM WineryDb.dbo.Orders o
WHERE o.Status IN ('Paid', 'Processing', 'Shipped', 'Completed')
  AND o.OrderDate IS NOT NULL;

INSERT INTO Fact_Sales (WineKey, CustomerKey, TimeKey, QuantitySold, TotalRevenue)
SELECT
    w.WineKey,
    c.CustomerKey,
    t.TimeKey,
    oi.Quantity,
    oi.Quantity * oi.UnitPrice
FROM WineryDb.dbo.OrderItems oi
INNER JOIN WineryDb.dbo.Orders o ON o.OrderId = oi.OrderId
INNER JOIN Dim_Wine w ON w.ProductId = oi.ProductId
INNER JOIN Dim_Customer c ON c.UserId = o.UserId
INNER JOIN Dim_Time t ON t.[Date] = CAST(o.OrderDate AS DATE)
WHERE o.Status IN ('Paid', 'Processing', 'Shipped', 'Completed');
GO


-- Screenshot ig?
-- Reconciliation (Audit checking, comparing live operational db [oltp] against reporting data warehouse [olap]
-- this verify that etl load transferred all records and revenue accurately
SELECT 'OLTP' AS Source, COUNT(*) AS Rows, SUM(oi.Quantity * oi.UnitPrice) AS Revenue
FROM WineryDb.dbo.OrderItems oi
INNER JOIN WineryDb.dbo.Orders o ON o.OrderId = oi.OrderId
WHERE o.Status IN ('Paid', 'Processing', 'Shipped', 'Completed')
UNION ALL
SELECT 'OLAP', COUNT(*), SUM(TotalRevenue)
FROM WineryDb_Replica.dbo.Fact_Sales;



-- Performance
USE WineryDb;
SET STATISTICS TIME ON;
SET STATISTICS IO ON;

/* 1. Highest earning wines */
SELECT TOP 10 w.WineName, SUM(oi.Quantity) AS Qty, SUM(oi.Quantity * oi.UnitPrice) AS Revenue
FROM OrderItems oi
INNER JOIN Wines w ON w.ProductId = oi.ProductId
INNER JOIN Orders o ON o.OrderId = oi.OrderId
WHERE o.Status IN ('Paid', 'Processing', 'Shipped', 'Completed')
GROUP BY w.WineName
ORDER BY Revenue DESC;

/* 2. Completed orders in a date range */
SELECT o.OrderId, o.UserId, u.FullName, o.OrderDate, o.TotalAmount
FROM Orders o
INNER JOIN Users u ON u.UserId = o.UserId
WHERE o.Status = 'Completed'
  AND o.OrderDate >= '2024-01-01'
  AND o.OrderDate < '2026-01-01'
ORDER BY o.OrderDate DESC;

/* 3. Low-stock wines that already sold */
SELECT w.WineName, w.Category, w.StockQuantity, SUM(oi.Quantity) AS Sold
FROM Wines w
INNER JOIN OrderItems oi ON oi.ProductId = w.ProductId
WHERE w.StockQuantity < 20
GROUP BY w.WineName, w.Category, w.StockQuantity
ORDER BY w.StockQuantity, Sold DESC;


--IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_OrderItems_ProductId' AND object_id = OBJECT_ID('OrderItems'))
--    CREATE INDEX IX_OrderItems_ProductId ON OrderItems(ProductId) INCLUDE (Quantity, UnitPrice, OrderId);

--IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_Orders_Status_OrderDate' AND object_id = OBJECT_ID('Orders'))
--    CREATE INDEX IX_Orders_Status_OrderDate ON Orders(Status, OrderDate) INCLUDE (UserId, TotalAmount);

--IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_Wines_Stock_Category' AND object_id = OBJECT_ID('Wines'))
--    CREATE INDEX IX_Wines_Stock_Category ON Wines(StockQuantity, Category) INCLUDE (WineName, ProductId);

---- checking logical name
--USE WineryDb;
--SELECT name AS LogicalName, type_desc AS FileType, physical_name AS FilePath
--FROM sys.database_files;

-- BACKUP
BACKUP DATABASE WineryDb
TO DISK = 'C:\SqlBackups\WineryDb_full.bak'
WITH FORMAT, INIT, STATS = 10;
GO

RESTORE DATABASE WineryDb_RecoveryTest
FROM DISK = 'C:\SqlBackups\WineryDb_full.bak'
WITH MOVE 'WineryDb' TO 'C:\SqlBackups\WineryDb_RecoveryTest.mdf',
     MOVE 'WineryDb_log' TO 'C:\SqlBackups\WineryDb_RecoveryTest_log.ldf',
     RECOVERY, REPLACE, STATS = 10;
GO

SELECT 'Original users' AS Source, COUNT(*) AS Total FROM WineryDb.dbo.Users
UNION ALL
SELECT 'Restored users', COUNT(*) FROM WineryDb_RecoveryTest.dbo.Users
UNION ALL
SELECT 'Original orders', COUNT(*) FROM WineryDb.dbo.Orders
UNION ALL
SELECT 'Restored orders', COUNT(*) FROM WineryDb_RecoveryTest.dbo.Orders;


Use WineryDb;

-- CHECKING INDEXES
SELECT 
    t.name AS TableName,
    i.name AS IndexName,
    i.type_desc AS IndexType,
    i.is_unique,
    i.is_primary_key,
    STRING_AGG(c.name, ', ') WITHIN GROUP (ORDER BY ic.key_ordinal) AS KeyColumns
FROM sys.indexes i
JOIN sys.tables t ON i.object_id = t.object_id
JOIN sys.index_columns ic ON i.object_id = ic.object_id AND i.index_id = ic.index_id
JOIN sys.columns c ON ic.object_id = c.object_id AND ic.column_id = c.column_id
WHERE t.name IN ('Orders', 'OrderItems', 'Wines', 'Users', 'Payments')
  AND i.name IS NOT NULL
GROUP BY t.name, i.name, i.type_desc, i.is_unique, i.is_primary_key
ORDER BY t.name, i.name;

CREATE INDEX IX_OrderItems_OrderId
    ON OrderItems (OrderId)
    INCLUDE (ProductId, Quantity, UnitPrice);

CREATE INDEX IX_Orders_UserId_OrderDate
    ON Orders (UserId, OrderDate DESC)
    INCLUDE (Status, TotalAmount);


use winerydb_replica;

SELECT
    t.name AS TableName,
    i.name AS IndexName,
    i.type_desc AS IndexType,
    i.is_primary_key,
    ic.is_included_column,
    ic.key_ordinal,
    c.name AS ColumnName
FROM sys.tables t
JOIN sys.indexes i
    ON t.object_id = i.object_id
JOIN sys.index_columns ic
    ON i.object_id = ic.object_id
   AND i.index_id = ic.index_id
JOIN sys.columns c
    ON ic.object_id = c.object_id
   AND ic.column_id = c.column_id
WHERE i.type > 0
ORDER BY t.name, i.name, ic.is_included_column, ic.key_ordinal;



CREATE INDEX IX_Fact_Sales_WineKey
    ON Fact_Sales (WineKey)
    INCLUDE (QuantitySold, TotalRevenue, TimeKey);

CREATE INDEX IX_Fact_Sales_TimeKey
    ON Fact_Sales (TimeKey)
    INCLUDE (WineKey, QuantitySold, TotalRevenue);

CREATE INDEX IX_Dim_Time_Year_Month
    ON Dim_Time ([Year], [Month])
    INCLUDE ([Date]);


USE WineryDb;

SELECT COUNT(*) AS Orders FROM Orders;
SELECT COUNT(*) AS OrderItems FROM OrderItems;

SELECT YEAR(OrderDate) AS [Year], MONTH(OrderDate) AS [Month], COUNT(*) AS Orders
FROM Orders
GROUP BY YEAR(OrderDate), MONTH(OrderDate)
ORDER BY [Year], [Month];

-- reloading warehouse
USE WineryDb_Replica;

DELETE FROM Fact_Sales;
DELETE FROM Dim_Wine;
DELETE FROM Dim_Customer;
DELETE FROM Dim_Time;

INSERT INTO Dim_Wine (ProductId, WineName, Category)
SELECT ProductId, WineName, Category
FROM WineryDb.dbo.Wines;

INSERT INTO Dim_Customer (UserId, FullName, Address)
SELECT UserId, FullName, Address
FROM WineryDb.dbo.Users;

INSERT INTO Dim_Time ([Date], [Month], Quarter, [Year])
SELECT DISTINCT
    CAST(o.OrderDate AS DATE),
    MONTH(o.OrderDate),
    DATEPART(QUARTER, o.OrderDate),
    YEAR(o.OrderDate)
FROM WineryDb.dbo.Orders o
WHERE o.Status IN ('Paid', 'Processing', 'Shipped', 'Completed')
  AND o.OrderDate IS NOT NULL;

INSERT INTO Fact_Sales (WineKey, CustomerKey, TimeKey, QuantitySold, TotalRevenue)
SELECT
    w.WineKey,
    c.CustomerKey,
    t.TimeKey,
    oi.Quantity,
    oi.Quantity * oi.UnitPrice
FROM WineryDb.dbo.OrderItems oi
INNER JOIN WineryDb.dbo.Orders o ON o.OrderId = oi.OrderId
INNER JOIN Dim_Wine w ON w.ProductId = oi.ProductId
INNER JOIN Dim_Customer c ON c.UserId = o.UserId
INNER JOIN Dim_Time t ON t.[Date] = CAST(o.OrderDate AS DATE)
WHERE o.Status IN ('Paid', 'Processing', 'Shipped', 'Completed');

SELECT 'OLTP' AS Source, COUNT(*) AS Rows, SUM(oi.Quantity * oi.UnitPrice) AS Revenue
FROM WineryDb.dbo.OrderItems oi
INNER JOIN WineryDb.dbo.Orders o ON o.OrderId = oi.OrderId
WHERE o.Status IN ('Paid', 'Processing', 'Shipped', 'Completed')
UNION ALL
SELECT 'OLAP', COUNT(*), SUM(TotalRevenue)
FROM WineryDb_Replica.dbo.Fact_Sales;


-- RERUN PERFORMANCE
USE WineryDb;
SET STATISTICS TIME ON;
SET STATISTICS IO ON;

/* 1. Highest earning wines */
SELECT TOP 10 w.WineName, SUM(oi.Quantity) AS Qty, SUM(oi.Quantity * oi.UnitPrice) AS Revenue
FROM OrderItems oi
INNER JOIN Wines w ON w.ProductId = oi.ProductId
INNER JOIN Orders o ON o.OrderId = oi.OrderId
WHERE o.Status IN ('Paid', 'Processing', 'Shipped', 'Completed')
GROUP BY w.WineName
ORDER BY Revenue DESC;

/* 2. Completed orders from October to November 2026 */
SELECT o.OrderId, o.UserId, u.FullName, o.OrderDate, o.TotalAmount
FROM Orders o
INNER JOIN Users u ON u.UserId = o.UserId
WHERE o.Status = 'Completed'
  AND o.OrderDate >= '2026-10-01'
  AND o.OrderDate < '2026-12-01'
ORDER BY o.OrderDate DESC;

/* 3. Low-stock wines that already sold */
SELECT w.WineName, w.Category, w.StockQuantity, SUM(oi.Quantity) AS Sold
FROM Wines w
INNER JOIN OrderItems oi ON oi.ProductId = w.ProductId
WHERE w.StockQuantity < 20
GROUP BY w.WineName, w.Category, w.StockQuantity
ORDER BY w.StockQuantity, Sold DESC;


-- RESTORE
BACKUP DATABASE WineryDb
TO DISK = 'C:\SqlBackups\WineryDb_full.bak'
WITH FORMAT, INIT, STATS = 10;
GO

RESTORE DATABASE WineryDb_RecoveryTest
FROM DISK = 'C:\SqlBackups\WineryDb_full.bak'
WITH MOVE 'WineryDb' TO 'C:\SqlBackups\WineryDb_RecoveryTest.mdf',
     MOVE 'WineryDb_log' TO 'C:\SqlBackups\WineryDb_RecoveryTest_log.ldf',
     RECOVERY, REPLACE, STATS = 10;
GO

SELECT 'Original orders' AS Source, COUNT(*) AS Total FROM WineryDb.dbo.Orders
UNION ALL
SELECT 'Restored orders', COUNT(*) FROM WineryDb_RecoveryTest.dbo.Orders
UNION ALL
SELECT 'Original order items', COUNT(*) FROM WineryDb.dbo.OrderItems
UNION ALL
SELECT 'Restored order items', COUNT(*) FROM WineryDb_RecoveryTest.dbo.OrderItems;






-- WAREHOUSE AFTER UPDATING WINENAME OF 4 WINES
USE WineryDb_Replica;

DELETE FROM Fact_Sales;
DELETE FROM Dim_Wine;
DELETE FROM Dim_Customer;
DELETE FROM Dim_Time;

INSERT INTO Dim_Wine (ProductId, WineName, Category)
SELECT ProductId, WineName, Category
FROM WineryDb.dbo.Wines;

INSERT INTO Dim_Customer (UserId, FullName, Address)
SELECT UserId, FullName, Address
FROM WineryDb.dbo.Users;

INSERT INTO Dim_Time ([Date], [Month], Quarter, [Year])
SELECT DISTINCT
    CAST(o.OrderDate AS DATE),
    MONTH(o.OrderDate),
    DATEPART(QUARTER, o.OrderDate),
    YEAR(o.OrderDate)
FROM WineryDb.dbo.Orders o
WHERE o.Status IN ('Paid', 'Processing', 'Shipped', 'Completed')
  AND o.OrderDate IS NOT NULL;

INSERT INTO Fact_Sales (WineKey, CustomerKey, TimeKey, QuantitySold, TotalRevenue)
SELECT
    w.WineKey,
    c.CustomerKey,
    t.TimeKey,
    oi.Quantity,
    oi.Quantity * oi.UnitPrice
FROM WineryDb.dbo.OrderItems oi
INNER JOIN WineryDb.dbo.Orders o ON o.OrderId = oi.OrderId
INNER JOIN Dim_Wine w ON w.ProductId = oi.ProductId
INNER JOIN Dim_Customer c ON c.UserId = o.UserId
INNER JOIN Dim_Time t ON t.[Date] = CAST(o.OrderDate AS DATE)
WHERE o.Status IN ('Paid', 'Processing', 'Shipped', 'Completed');



-- CHECKING
SELECT 'OLTP' AS Source, COUNT(*) AS Rows, SUM(oi.Quantity * oi.UnitPrice) AS Revenue
FROM WineryDb.dbo.OrderItems oi
INNER JOIN WineryDb.dbo.Orders o ON o.OrderId = oi.OrderId
WHERE o.Status IN ('Paid', 'Processing', 'Shipped', 'Completed')
UNION ALL
SELECT 'OLAP', COUNT(*), SUM(TotalRevenue)
FROM WineryDb_Replica.dbo.Fact_Sales;


-- RECOVERY
BACKUP DATABASE WineryDb
TO DISK = 'C:\SqlBackups\WineryDb_full.bak'
WITH FORMAT, INIT, STATS = 10;
GO

RESTORE DATABASE WineryDb_RecoveryTest
FROM DISK = 'C:\SqlBackups\WineryDb_full.bak'
WITH MOVE 'WineryDb' TO 'C:\SqlBackups\WineryDb_RecoveryTest.mdf',
     MOVE 'WineryDb_log' TO 'C:\SqlBackups\WineryDb_RecoveryTest_log.ldf',
     RECOVERY, REPLACE, STATS = 10;
GO

SELECT 'Original orders' AS Source, COUNT(*) AS Total FROM WineryDb.dbo.Orders
UNION ALL
SELECT 'Restored orders', COUNT(*) FROM WineryDb_RecoveryTest.dbo.Orders
UNION ALL
SELECT 'Original order items', COUNT(*) FROM WineryDb.dbo.OrderItems
UNION ALL
SELECT 'Restored order items', COUNT(*) FROM WineryDb_RecoveryTest.dbo.OrderItems;