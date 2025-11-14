<?php
/**
 * Payment History API
 * Returns all payments for the authenticated user
 */

header('Content-Type: application/json');
header('Access-Control-Allow-Origin: http://localhost:5173');
header('Access-Control-Allow-Credentials: true');
header('Access-Control-Allow-Methods: GET, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit();
}

require_once '../config.php';
require_once '../jwt.php';

// Get authorization header
$authHeader = null;

if (isset($_SERVER['HTTP_AUTHORIZATION'])) {
    $authHeader = $_SERVER['HTTP_AUTHORIZATION'];
} elseif (isset($_SERVER['REDIRECT_HTTP_AUTHORIZATION'])) {
    $authHeader = $_SERVER['REDIRECT_HTTP_AUTHORIZATION'];
} elseif (function_exists('getallheaders')) {
    $headers = getallheaders();
    if (isset($headers['Authorization'])) {
        $authHeader = $headers['Authorization'];
    }
}

if (!$authHeader) {
    sendError('Authorization header missing', 401);
}

$token = str_replace('Bearer ', '', $authHeader);

if (empty($token) || $token === 'Bearer null' || $token === 'null') {
    sendError('Invalid token format', 401);
}

// Verify JWT
try {
    $decoded = verifyJWT($token, JWT_SECRET);
    $userID = $decoded['id'] ?? $decoded['userID'] ?? null;
    
    if (!$userID) {
        sendError('Invalid token: missing userID', 401);
    }
} catch (Exception $e) {
    sendError('Invalid token: ' . $e->getMessage(), 401);
}

$conn = getDBConnection();

// Fetch all payments for this user
$stmt = $conn->prepare('
    SELECT 
        p.paymentID,
        p.amount,
        p.currency,
        p.paymentMethod,
        p.walletType,
        p.status,
        p.transactionID,
        p.createdAt,
        pr.productID,
        pr.productName,
        pr.durationDays,
        pr.unlockTier
    FROM payments p
    LEFT JOIN products pr ON p.productID = pr.productID
    WHERE p.userID = ?
    ORDER BY p.createdAt DESC
    LIMIT 100
');

if (!$stmt) {
    sendError('Database prepare error: ' . $conn->error, 500);
}

$stmt->bind_param('s', $userID);

if (!$stmt->execute()) {
    sendError('Database execute error: ' . $stmt->error, 500);
}

$result = $stmt->get_result();

$payments = [];
while ($row = $result->fetch_assoc()) {
    // Format date
    $row['createdAt'] = date('M d, Y H:i', strtotime($row['createdAt']));
    
    // Format status with badge color
    $statusMap = [
        'completed' => 'success',
        'pending' => 'info',
        'failed' => 'error',
        'refunded' => 'warning'
    ];
    $row['statusBadge'] = $statusMap[$row['status']] ?? 'default';
    
    $payments[] = $row;
}

$stmt->close();
$conn->close();

sendResponse([
    'success' => true,
    'payments' => $payments,
    'total' => count($payments)
]);
?>
