-- ============================================================================
-- 1. PRIMARY DATABASE (OLTP)
-- ============================================================================
CREATE DATABASE WineryDb;
GO

USE WineryDb;
GO

-- ============================================================================
-- 2. IDENTITY & CATALOG TABLES
-- ============================================================================
CREATE TABLE Roles (
    RoleId INT IDENTITY(1,1) PRIMARY KEY,
    RoleName VARCHAR(15) NOT NULL UNIQUE
);

CREATE TABLE Users (
    UserId INT IDENTITY(1,1) PRIMARY KEY,
    FullName VARCHAR(100) NOT NULL,
    Email VARCHAR(50) NOT NULL UNIQUE,
    PasswordHash VARCHAR(255) NOT NULL DEFAULT '',
    PasswordSalt VARCHAR(255) NOT NULL DEFAULT '',
    Phone VARCHAR(13) NULL,
    Address VARCHAR(255) NULL,
    CreatedAt DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
    RoleId INT NOT NULL
        CONSTRAINT DF_Users_RoleId DEFAULT 3
        CONSTRAINT FK_Users_Roles FOREIGN KEY REFERENCES Roles(RoleId) ON DELETE CASCADE
);

CREATE TABLE Wines (
    ProductId INT IDENTITY(1,1) PRIMARY KEY,
    WineName VARCHAR(100) NOT NULL,
    Description VARCHAR(500) NULL,
    Price DECIMAL(18,2) NOT NULL,
    StockQuantity INT NOT NULL DEFAULT 0,
    Category NVARCHAR(50) NULL,
    ImageUrl VARCHAR(500) NULL,
    CreatedAt DATETIME DEFAULT GETDATE()
);
GO

-- ============================================================================
-- 3. CART, ORDERS & XENDIT PAYMENTS
-- ============================================================================
CREATE TABLE Carts (
    CartId INT IDENTITY(1,1) PRIMARY KEY,
    UserId INT NOT NULL
        CONSTRAINT FK_Carts_Users FOREIGN KEY REFERENCES Users(UserId) ON DELETE CASCADE,
    CreatedAt DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
    UpdatedAt DATETIME2 NOT NULL DEFAULT GETUTCDATE()
);

CREATE TABLE CartItems (
    CartItemId INT IDENTITY(1,1) PRIMARY KEY,
    CartId INT NOT NULL
        CONSTRAINT FK_CartItems_Carts FOREIGN KEY REFERENCES Carts(CartId) ON DELETE CASCADE,
    ProductId INT NOT NULL
        CONSTRAINT FK_CartItems_Wines FOREIGN KEY REFERENCES Wines(ProductId),
    Quantity INT NOT NULL CHECK (Quantity > 0),
    UnitPrice DECIMAL(18,2) NOT NULL,
    AddedAt DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
    CONSTRAINT UQ_CartItems_Cart_Product UNIQUE (CartId, ProductId)
);

CREATE TABLE Orders (
    OrderId INT IDENTITY(1,1) PRIMARY KEY,
    UserId INT NOT NULL
        CONSTRAINT FK_Orders_Users FOREIGN KEY REFERENCES Users(UserId) ON DELETE CASCADE,
    OrderDate DATETIME DEFAULT GETDATE(),
    TotalAmount DECIMAL(18,2) NOT NULL,
    Status NVARCHAR(50) NOT NULL DEFAULT 'Pending'
);

CREATE TABLE OrderItems (
    OrderItemId INT IDENTITY(1,1) PRIMARY KEY,
    OrderId INT NOT NULL
        CONSTRAINT FK_OrderItems_Orders FOREIGN KEY REFERENCES Orders(OrderId) ON DELETE CASCADE,
    ProductId INT NOT NULL
        CONSTRAINT FK_OrderItems_Wines FOREIGN KEY REFERENCES Wines(ProductId),
    Quantity INT NOT NULL,
    UnitPrice DECIMAL(18,2) NOT NULL
);

CREATE TABLE Payments (
    PaymentId INT IDENTITY(1,1) PRIMARY KEY,
    OrderId INT NOT NULL
        CONSTRAINT FK_Payments_Orders FOREIGN KEY REFERENCES Orders(OrderId),
    PaymentProvider NVARCHAR(50) NOT NULL,
    ProviderPaymentId NVARCHAR(100) NULL,
    Amount DECIMAL(18,2) NOT NULL,
    Currency NVARCHAR(3) NOT NULL DEFAULT 'PHP',
    Status NVARCHAR(30) NOT NULL,
    PaymentMethod NVARCHAR(50) NULL,
    PaidAt DATETIME2 NULL,
    CreatedAt DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
    RawResponse NVARCHAR(MAX) NULL
);

CREATE INDEX IX_Payments_OrderId ON Payments(OrderId);
CREATE INDEX IX_Payments_ProviderPaymentId ON Payments(ProviderPaymentId);
GO

-- ============================================================================
-- 4. AI SOMMELIER CHATBOT & AUDIT LOGS
-- ============================================================================
CREATE TABLE FAQs (
    FaqId INT IDENTITY(1,1) PRIMARY KEY,
    Question NVARCHAR(255) NOT NULL,
    Answer NVARCHAR(MAX) NOT NULL
);

CREATE TABLE ChatSessions (
    SessionId INT IDENTITY(1,1) PRIMARY KEY,
    UserId INT NOT NULL
        CONSTRAINT FK_ChatSessions_Users FOREIGN KEY REFERENCES Users(UserId) ON DELETE CASCADE,
    StartedAt DATETIME DEFAULT GETDATE()
);

CREATE TABLE ChatMessages (
    MessageId INT IDENTITY(1,1) PRIMARY KEY,
    SessionId INT NOT NULL
        CONSTRAINT FK_ChatMessages_ChatSessions FOREIGN KEY REFERENCES ChatSessions(SessionId) ON DELETE CASCADE,
    MessageText NVARCHAR(MAX) NOT NULL,
    IsBot BIT NOT NULL,
    SentAt DATETIME DEFAULT GETDATE()
);

CREATE TABLE AuditLogs (
    AuditLogId BIGINT IDENTITY(1,1) PRIMARY KEY,
    UserId INT NULL,
    Action NVARCHAR(100) NOT NULL,
    EntityName NVARCHAR(50) NULL,
    EntityId NVARCHAR(50) NULL,
    OldValues NVARCHAR(MAX) NULL,
    NewValues NVARCHAR(MAX) NULL,
    IpAddress NVARCHAR(45) NULL,
    UserAgent NVARCHAR(500) NULL,
    CreatedAt DATETIME2 NOT NULL DEFAULT GETUTCDATE()
);

CREATE INDEX IX_AuditLogs_UserId ON AuditLogs(UserId);
CREATE INDEX IX_AuditLogs_Action ON AuditLogs(Action);
CREATE INDEX IX_AuditLogs_CreatedAt ON AuditLogs(CreatedAt DESC);
CREATE INDEX IX_AuditLogs_Entity ON AuditLogs(EntityName, EntityId);
GO

-- ============================================================================
-- 5. SEED DATA (ROLES, USERS, WINES, ORDERS, FAQS)
-- ============================================================================
-- RoleId: 1 = Admin, 2 = Staff, 3 = Customer
INSERT INTO Roles (RoleName) VALUES
('Admin'),
('Staff'),
('Customer');
GO

INSERT INTO Users (FullName, Email, Phone, Address, RoleId) VALUES
('Natsu Dragneel', 'natsu.dragneel@fairytail.guild', '09171234561', 'Magnolia Town, Fiore', 3),
('Lucy Heartfilia', 'lucy.heartfilia@fairytail.guild', '09171234562', 'Lucy Apartment, Magnolia', 3),
('Gray Fullbuster', 'gray.fullbuster@fairytail.guild', '09171234563', 'Ice Village, Fiore', 3),
('Wendy Marvell', 'wendy.marvell@fairytail.guild', '09171234564', 'Cait Shelter, Fiore', 3),
('Erza Scarlet', 'erza.scarlet@fairytail.guild', '09171234566', 'Fairy Hills Dorm, Magnolia', 1),
('Makarov Dreyar', 'makarov.dreyar@fairytail.guild', '09171234567', 'Guild Master Hall, Magnolia', 1),
('Mirajane Strauss', 'mirajane.strauss@fairytail.guild', '09171234568', 'Fairy Tail Bar, Magnolia', 1),
('Jellal Fernandes', 'Jellal_f@gmail.com', '09471334521', 'Magnolia Town, Fiore', 2);
GO

INSERT INTO Wines (WineName, Description, Price, StockQuantity, Category) VALUES
('Penfolds Grange Shiraz', 'Iconic Australian full-bodied red wine with notes of dark berries, chocolate, and spice.', 38000.00, 10, 'Red Wine'),
('Cloudy Bay Sauvignon Blanc', 'Famous New Zealand white wine with vibrant lime, passionfruit, and crisp acidity.', 2400.00, 45, 'White Wine'),
('Dom Pérignon Vintage Champagne', 'Prestigious French vintage champagne with delicate notes of brioche, citrus, and minerality.', 15500.00, 15, 'Sparkling Wine'),
('Whispering Angel Rosé', 'Classic Côtes de Provence rosé with subtle strawberry, peach, and floral notes.', 1850.00, 60, 'Rosé Wine'),
('Robert Mondavi Cabernet Sauvignon', 'Rich Napa Valley red wine with flavors of black currant, plum, oak, and cedar.', 3200.00, 30, 'Red Wine');
GO

INSERT INTO Orders (UserId, TotalAmount, Status) VALUES
(1, 6400.00, 'Completed'),
(2, 4250.00, 'Pending'),
(3, 15500.00, 'Processing'),
(4, 2400.00, 'Completed'),
(5, 38000.00, 'Completed');
GO

INSERT INTO OrderItems (OrderId, ProductId, Quantity, UnitPrice) VALUES
(1, 5, 2, 3200.00),
(2, 2, 1, 2400.00),
(2, 4, 1, 1850.00),
(3, 3, 1, 15500.00),
(4, 2, 1, 2400.00),
(5, 1, 1, 38000.00);
GO

INSERT INTO FAQs (Question, Answer) VALUES
('What is the price range of your wines?', 'Our wines range from ₱1,850.00 for our Whispering Angel Rosé up to ₱38,000.00 for our premium Penfolds Grange Shiraz.'),
('How long is the shelf life of unopened wine?', 'Unopened red wines generally last 2–3 years beyond the printed expiration date, white wines 1–2 years, and fine vintage champagnes/reds can age gracefully for 10–20+ years when stored in a cool, dark environment.'),
('How can I check if a wine is in stock?', 'You can browse our online catalog under the /api/v1/Wines endpoint to view real-time stock quantities for every bottle.'),
('Do you offer delivery to my address?', 'Yes! We deliver across Metro Manila and surrounding provinces. Standard delivery takes 2 to 4 business days.'),
('How should I store wine after opening?', 'Once opened, recork the bottle tightly and store red wines in a cool place for 3–5 days. White, rosé, and sparkling wines should be refrigerated and consumed within 1–3 days.');
GO

-- ============================================================================
-- 6. ANALYTICS WAREHOUSE DATABASE (OLAP STAR SCHEMA)
-- ============================================================================
CREATE DATABASE WineryDb_Replica;
GO

USE WineryDb_Replica;
GO

CREATE TABLE Dim_Wine (
    WineKey INT IDENTITY(1,1) PRIMARY KEY,
    ProductId INT,
    WineName VARCHAR(100),
    Category NVARCHAR(50)
);

CREATE TABLE Dim_Customer (
    CustomerKey INT IDENTITY(1,1) PRIMARY KEY,
    UserId INT,
    FullName VARCHAR(100),
    Address VARCHAR(255)
);

CREATE TABLE Dim_Time (
    TimeKey INT IDENTITY(1,1) PRIMARY KEY,
    Date DATETIME,
    Month INT,
    Quarter INT,
    Year INT
);

CREATE TABLE Fact_Sales (
    SalesId INT IDENTITY(1,1) PRIMARY KEY,
    WineKey INT NOT NULL CONSTRAINT FK_FactSales_DimWine FOREIGN KEY REFERENCES Dim_Wine(WineKey),
    CustomerKey INT NOT NULL CONSTRAINT FK_FactSales_DimCustomer FOREIGN KEY REFERENCES Dim_Customer(CustomerKey),
    TimeKey INT NOT NULL CONSTRAINT FK_FactSales_DimTime FOREIGN KEY REFERENCES Dim_Time(TimeKey),
    QuantitySold INT NOT NULL,
    TotalRevenue DECIMAL(18,2) NOT NULL
);
GO