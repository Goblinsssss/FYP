<?php
header('Access-Control-Allow-Origin: http://localhost:5173');
header('Access-Control-Allow-Methods: POST, OPTIONS');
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
if (isset($_SERVER['HTTP_AUTHORIZATION'])) {
    $authHeader = $_SERVER['HTTP_AUTHORIZATION'];
} elseif (isset($_SERVER['REDIRECT_HTTP_AUTHORIZATION'])) {
    $authHeader = $_SERVER['REDIRECT_HTTP_AUTHORIZATION'];
}

if (!$authHeader) {
    sendError('Authorization header missing', 401);
}

$token = str_replace('Bearer ', '', $authHeader);
$decoded = verifyJWT($token, JWT_SECRET);

if (!$decoded || !isset($decoded['id'])) {
    sendError('Invalid token', 401);
}

$userID = $decoded['id'];
$data = getJsonInput();

$difficultyLevel = $data['difficultyLevel'] ?? '';

if (empty($difficultyLevel)) {
    sendError('difficultyLevel is required');
}

$conn = getDBConnection();

// Check access
$accessCheck = checkContentAccess($conn, $userID, $difficultyLevel);

// Get subscription status
$subscriptionStatus = getUserSubscriptionStatus($conn, $userID);

sendResponse([
    'success' => true,
    'allowed' => $accessCheck['allowed'],
    'reason' => $accessCheck['reason'],
    'message' => $accessCheck['message'] ?? null,
    'requiresPayment' => $accessCheck['requiresPayment'],
    'subscriptionStatus' => $subscriptionStatus
]);

$conn->close();
?>

