<?php
header('Access-Control-Allow-Origin: http://localhost:5173');
header('Access-Control-Allow-Credentials: true');
header('Access-Control-Allow-Methods: GET, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization');
header('Content-Type: application/json');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit();
}

require_once '../config.php';

$conn = getDBConnection();

// Get all active products
$sql = "SELECT 
    productID, 
    productName, 
    description, 
    price, 
    unlockTier, 
    durationDays, 
    productType, 
    isActive,
    createdAt
FROM products 
WHERE isActive = 1
ORDER BY price ASC";

$result = $conn->query($sql);

if ($result) {
    $products = [];
    while ($row = $result->fetch_assoc()) {
        $products[] = $row;
    }
    sendResponse([
        'success' => true,
        'products' => $products
    ]);
} else {
    sendError('Failed to fetch products', 500);
}

$conn->close();
?>

