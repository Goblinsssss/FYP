<?php
header('Access-Control-Allow-Origin: http://localhost:5173');
header('Access-Control-Allow-Credentials: true');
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
} elseif (function_exists('getallheaders')) {
    $headers = getallheaders();
    if (isset($headers['Authorization'])) {
        $authHeader = $headers['Authorization'];
    }
}

if (!$authHeader) {
    http_response_code(401);
    echo json_encode(['success' => false, 'error' => 'Authorization header missing']);
    exit();
}

$token = str_replace('Bearer ', '', $authHeader);

if (empty($token) || $token === 'Bearer null' || $token === 'null') {
    http_response_code(401);
    echo json_encode(['success' => false, 'error' => 'Invalid token format']);
    exit();
}

$decoded = verifyJWT($token, JWT_SECRET);

if (!$decoded || !isset($decoded['id'])) {
    http_response_code(401);
    echo json_encode(['success' => false, 'error' => 'Invalid token']);
    exit();
}

$userID = $decoded['id'];
$conn = getDBConnection();

try {
    // Get current subscription info
    $stmt = $conn->prepare("SELECT userID, subscriptionTier, subscriptionEndsAt FROM users WHERE userID = ?");
    if (!$stmt) {
        throw new Exception("Prepare failed: " . $conn->error);
    }
    
    $stmt->bind_param('s', $userID);
    $stmt->execute();
    $result = $stmt->get_result();
    $user = $result->fetch_assoc();
    $stmt->close();
    
    if (!$user) {
        http_response_code(404);
        echo json_encode(['success' => false, 'error' => 'User not found']);
        exit();
    }
    
    $tier = strtolower($user['subscriptionTier'] ?? 'free');
    $endsAt = $user['subscriptionEndsAt'];
    $wasDowngraded = false;
    
    // Check if subscription has expired
    if ($tier !== 'free' && $endsAt !== null) {
        try {
            $endDate = new DateTime($endsAt);
            $now = new DateTime();
            
            // If subscription is expired, downgrade to free
            if ($now >= $endDate) {
                $updateStmt = $conn->prepare("UPDATE users SET subscriptionTier = 'free', subscriptionEndsAt = NULL WHERE userID = ?");
                if (!$updateStmt) {
                    throw new Exception("Prepare failed: " . $conn->error);
                }
                
                $updateStmt->bind_param('s', $userID);
                $updateStmt->execute();
                $updateStmt->close();
                
                error_log("SUBSCRIPTION DOWNGRADE: User $userID downgraded from $tier to free (expired on $endsAt)");
                $wasDowngraded = true;
                
                // Update tier to free for return
                $tier = 'free';
                $endsAt = null;
            }
        } catch (Exception $e) {
            error_log("Error checking subscription expiry: " . $e->getMessage());
        }
    }
    
    // Calculate days remaining if still active
    $daysRemaining = null;
    if ($tier !== 'free' && $endsAt !== null) {
        try {
            $endDate = new DateTime($endsAt);
            $now = new DateTime();
            $diff = $now->diff($endDate);
            $daysRemaining = $diff->days;
        } catch (Exception $e) {
            // Silently fail
        }
    }
    
    echo json_encode([
        'success' => true,
        'subscriptionTier' => $tier,
        'subscriptionEndsAt' => $endsAt,
        'daysRemaining' => $daysRemaining,
        'wasDowngraded' => $wasDowngraded
    ]);
    
} catch (Exception $e) {
    error_log("Error in check-subscription-expiry: " . $e->getMessage());
    http_response_code(500);
    echo json_encode(['success' => false, 'error' => $e->getMessage()]);
}

$conn->close();
?>
