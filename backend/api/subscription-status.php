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
require_once '../jwt.php';
require_once '../services/access-control.php';

// Verify JWT token
$authHeader = null;

// Try multiple ways to get Authorization header (Apache compatibility)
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

// Validate token format
if (empty($token) || $token === 'Bearer null' || $token === 'null') {
    error_log('SUBSCRIPTION-STATUS: Invalid token format - ' . $token);
    sendError('Invalid token format', 401);
}

$decoded = verifyJWT($token, JWT_SECRET);

if (!$decoded || !isset($decoded['id'])) {
    error_log('SUBSCRIPTION-STATUS: JWT verification failed for token: ' . substr($token, 0, 50));
    sendError('Invalid token', 401);
}

$userID = $decoded['id'];
$conn = getDBConnection();

// Get subscription status
$hasPremium = hasPremiumSubscription($conn, $userID);
$subscriptionStatus = getUserSubscriptionStatus($conn, $userID);

// Get active payments for this user
$stmt = $conn->prepare('
    SELECT p.*, pr.productName, pr.unlockTier 
    FROM payments p 
    LEFT JOIN products pr ON p.productID = pr.productID 
    WHERE p.userID = ? 
    ORDER BY p.createdAt DESC
    LIMIT 10
');
$stmt->bind_param('s', $userID);
$stmt->execute();
$result = $stmt->get_result();

$payments = [];
while ($row = $result->fetch_assoc()) {
    $payments[] = $row;
}
$stmt->close();

sendResponse([
    'success' => true,
    'hasPremium' => $hasPremium,
    'subscriptionStatus' => $subscriptionStatus,
    'recentPayments' => $payments
]);

$conn->close();
?>

