<?php
require_once '../cors.php';  // Include CORS headers
require_once '../config.php';
require_once '../jwt.php';
require_once '../services/achievement-checker.php';

// Helper functions for lockout management
function isLocked($row) {
    if (!$row) return false;
    if (empty($row['locked_until'])) return false;
    try {
        $lockedUntil = new DateTime($row['locked_until']);
        $now = new DateTime();
        return $now < $lockedUntil;
    } catch (Exception $e) {
        return false;
    }
}

function clearLockout($conn, $table, $idField, $id) {
    $zero = 0;
    $stmt = $conn->prepare("UPDATE `$table` SET failed_attempts = ?, locked_until = NULL WHERE `$idField` = ?");
    $stmt->bind_param('is', $zero, $id);
    $stmt->execute();
    $stmt->close();
}

function clearExpiredLockout($conn, $table, $idField, $id, $row) {
    if (empty($row['locked_until'])) {
        return true; // Not locked
    }
    
    try {
        // Use SQL timestamp comparison to avoid timezone issues
        $checkStmt = $conn->prepare("SELECT CASE WHEN NOW() >= ? THEN 1 ELSE 0 END as expired");
        $checkStmt->bind_param('s', $row['locked_until']);
        $checkStmt->execute();
        $timeCheckResult = $checkStmt->get_result();
        $timeCheck = $timeCheckResult->fetch_assoc();
        $checkStmt->close();
        
        $isExpired = $timeCheck['expired'] == 1;
        
        if ($isExpired) {
            error_log("Lockout expired for $idField $id. DB comparison: NOW() >= locked_until ({$row['locked_until']}). Clearing locked_until ONLY.");
            // IMPORTANT: Only clear locked_until, NOT failed_attempts
            $stmt = $conn->prepare("UPDATE `$table` SET locked_until = NULL WHERE `$idField` = ?");
            $stmt->bind_param('s', $id);
            $stmt->execute();
            $stmt->close();
            return true; // Lockout cleared
        }
        
        error_log("Lockout still active for $idField $id. DB comparison: NOW() < locked_until ({$row['locked_until']})");
        return false; // Still locked
    } catch (Exception $e) {
        error_log("Error checking lockout expiry: " . $e->getMessage());
        return true; // On error, allow login
    }
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    sendError('Method not allowed', 405);
}

$data = getJsonInput();
$idToken = $data['idToken'] ?? '';

if (empty(GOOGLE_CLIENT_ID)) {
    sendError('Google Sign-In not configured. Server missing GOOGLE_CLIENT_ID.', 500);
}

if (empty($idToken)) {
    sendError('Missing Google ID token', 400);
}

// Verify the token with Google tokeninfo endpoint
$verifyUrl = 'https://oauth2.googleapis.com/tokeninfo?id_token=' . urlencode($idToken);
$ctx = stream_context_create([
    'http' => [
        'timeout' => 5,
    ]
]);

error_log('Verifying Google token from URL: ' . $verifyUrl);
$resp = @file_get_contents($verifyUrl, false, $ctx);

if ($resp === false) {
    error_log('Failed to verify Google token - tokeninfo request failed');
    sendError('Failed to verify Google ID token. Please try again.', 401);
}

$payload = json_decode($resp, true);
if (!is_array($payload)) {
    error_log('Invalid token response: ' . $resp);
    sendError('Invalid token response', 401);
}

// Check for token errors
if (isset($payload['error'])) {
    error_log('Google token error: ' . $payload['error']);
    sendError('Invalid Google token: ' . $payload['error'], 401);
}

// Validate audience (Client ID)
if (($payload['aud'] ?? '') !== GOOGLE_CLIENT_ID) {
    error_log('Token audience mismatch. Expected: ' . GOOGLE_CLIENT_ID . ', Got: ' . ($payload['aud'] ?? 'none'));
    sendError('Invalid Google token audience', 401);
}

// Validate issuer
if (!in_array($payload['iss'] ?? '', ['https://accounts.google.com', 'accounts.google.com'])) {
    error_log('Invalid token issuer: ' . ($payload['iss'] ?? 'none'));
    sendError('Invalid token issuer', 401);
}

$email = $payload['email'] ?? '';
$emailVerified = filter_var($payload['email_verified'] ?? false, FILTER_VALIDATE_BOOLEAN);
$name = $payload['name'] ?? '';
$googleId = $payload['sub'] ?? ''; // Google's unique user ID

if (!$email || !$emailVerified) {
    sendError('Google account email not verified', 401);
}

if (empty($googleId)) {
    sendError('Invalid Google user ID', 401);
}

$conn = getDBConnection();

// Auto-create google_id column if it doesn't exist
$result = $conn->query("SHOW COLUMNS FROM users LIKE 'google_id'");
if ($result->num_rows == 0) {
    $conn->query("ALTER TABLE users ADD COLUMN google_id VARCHAR(255) NULL UNIQUE AFTER email");
    error_log('Created google_id column in users table');
}

// Auto-create auth_provider column if it doesn't exist
$result = $conn->query("SHOW COLUMNS FROM users LIKE 'auth_provider'");
if ($result->num_rows == 0) {
    $conn->query("ALTER TABLE users ADD COLUMN auth_provider VARCHAR(50) DEFAULT 'local' AFTER google_id");
    error_log('Created auth_provider column in users table');
}

// SCENARIO 1: Check if user with this Google ID already exists (already linked)
$stmt = $conn->prepare('SELECT * FROM users WHERE google_id = ? AND google_id IS NOT NULL');
$stmt->bind_param('s', $googleId);
$stmt->execute();
$result = $stmt->get_result();

if ($result->num_rows > 0) {
    // SCENARIO 1: User with this Google ID exists - AUTO LOGIN
    $user = $result->fetch_assoc();
    $userID = $user['userID'];
    
    error_log('Google user found by google_id: ' . $googleId . ', userID: ' . $userID);

    // Check and clear expired lockout first
    if (!clearExpiredLockout($conn, 'users', 'userID', $userID, $user)) {
        // Still locked - calculate time remaining using SQL
        $timeStmt = $conn->prepare("SELECT TIMESTAMPDIFF(SECOND, NOW(), ?) as seconds_remaining");
        $timeStmt->bind_param('s', $user['locked_until']);
        $timeStmt->execute();
        $timeResult = $timeStmt->get_result();
        $timeRow = $timeResult->fetch_assoc();
        $timeStmt->close();
        
        $secondsRemaining = max(0, $timeRow['seconds_remaining']);
        sendError('Account temporarily locked due to failed login attempts. Try again in ' . ceil($secondsRemaining) . ' seconds.', 423);
    }

    // Clear any remaining lockout (should already be done, but ensure it)
    clearLockout($conn, 'users', 'userID', $userID);

    // Update login streak
    date_default_timezone_set('Asia/Kuala_Lumpur');
    $today = date('Y-m-d');
    $lastLoginDate = $user['lastLogin'] ? date('Y-m-d', strtotime($user['lastLogin'])) : null;
    $currentStreak = (int)($user['login_streak'] ?? 0);

    if ($lastLoginDate === $today) {
        $newStreak = $currentStreak;
    } elseif ($lastLoginDate === date('Y-m-d', strtotime('-1 day'))) {
        $newStreak = $currentStreak + 1;
    } elseif ($lastLoginDate !== null && $lastLoginDate < date('Y-m-d', strtotime('-1 day'))) {
        $newStreak = 1;
    } else {
        $newStreak = 1;
    }

    $updateStmt = $conn->prepare("UPDATE users SET lastLogin = NOW(), login_streak = ? WHERE userID = ?");
    $updateStmt->bind_param('is', $newStreak, $userID);
    $updateStmt->execute();
    $updateStmt->close();

    $newAchievements = checkAndAwardAchievements($conn, $userID);

    // Get profile_pic if exists
    $profilePicBase64 = null;
    if ($user['profile_pic']) {
        $profilePicBase64 = 'data:image/jpeg;base64,' . base64_encode($user['profile_pic']);
    }

    $token = generateJWT([
        'id' => $user['userID'],
        'email' => $user['email'],
        'name' => $user['name'] ?: $name,
        'role' => 'user',
        'exp' => time() + (24 * 60 * 60)
    ], JWT_SECRET);

    sendResponse([
        'success' => true,
        'message' => 'Login successful',
        'token' => $token,
        'user' => [
            'id' => $user['userID'],
            'userID' => $user['userID'],
            'email' => $user['email'],
            'name' => $user['name'] ?: $name,
            'learning_level' => $user['learning_level'] ?? 'Beginner',
            'total_xp' => $user['total_xp'] ?? 0,
            'role' => 'user',
            'auth_provider' => 'google',
            'google_linked' => true,
            'profile_pic' => $profilePicBase64
        ],
        'achievements' => $newAchievements
    ]);
}

// SCENARIO 2 & 3: Check if user with this email exists (not linked to Google yet)
$stmt = $conn->prepare('SELECT * FROM users WHERE email = ?');
$stmt->bind_param('s', $email);
$stmt->execute();
$result = $stmt->get_result();

if ($result->num_rows > 0) {
    // SCENARIO 2: User exists with this email but Google not linked yet
    $user = $result->fetch_assoc();
    $userID = $user['userID'];
    
    error_log('User found by email: ' . $email . ', linking Google ID: ' . $googleId);

    // Check and clear expired lockout first
    if (!clearExpiredLockout($conn, 'users', 'userID', $userID, $user)) {
        // Still locked - calculate time remaining using SQL
        $timeStmt = $conn->prepare("SELECT TIMESTAMPDIFF(SECOND, NOW(), ?) as seconds_remaining");
        $timeStmt->bind_param('s', $user['locked_until']);
        $timeStmt->execute();
        $timeResult = $timeStmt->get_result();
        $timeRow = $timeResult->fetch_assoc();
        $timeStmt->close();
        
        $secondsRemaining = max(0, $timeRow['seconds_remaining']);
        sendError('Account temporarily locked due to failed login attempts. Try again in ' . ceil($secondsRemaining) . ' seconds.', 423);
    }

    // Clear any remaining lockout (should already be done, but ensure it)
    clearLockout($conn, 'users', 'userID', $userID);    // Clear any remaining lockout (should already be done, but ensure it)
    clearLockout($conn, 'users', 'userID', $userID);

    // Check if they have a password (local account) - we'll still allow linking
    $hasPassword = !empty($user['password']);
    
    // Update login streak
    date_default_timezone_set('Asia/Kuala_Lumpur');
    $today = date('Y-m-d');
    $lastLoginDate = $user['lastLogin'] ? date('Y-m-d', strtotime($user['lastLogin'])) : null;
    $currentStreak = (int)($user['login_streak'] ?? 0);

    if ($lastLoginDate === $today) {
        $newStreak = $currentStreak;
    } elseif ($lastLoginDate === date('Y-m-d', strtotime('-1 day'))) {
        $newStreak = $currentStreak + 1;
    } elseif ($lastLoginDate !== null && $lastLoginDate < date('Y-m-d', strtotime('-1 day'))) {
        $newStreak = 1;
    } else {
        $newStreak = 1;
    }

    // Link Google ID to this account and update login
    $updateStmt = $conn->prepare("UPDATE users SET google_id = ?, lastLogin = NOW(), login_streak = ?, auth_provider = 'google' WHERE userID = ?");
    $updateStmt->bind_param('sis', $googleId, $newStreak, $userID);
    $updateStmt->execute();
    $updateStmt->close();

    $newAchievements = checkAndAwardAchievements($conn, $userID);

    // Get profile_pic if exists
    $profilePicBase64 = null;
    if ($user['profile_pic']) {
        $profilePicBase64 = 'data:image/jpeg;base64,' . base64_encode($user['profile_pic']);
    }

    $token = generateJWT([
        'id' => $user['userID'],
        'email' => $user['email'],
        'name' => $user['name'] ?: $name,
        'role' => 'user',
        'exp' => time() + (24 * 60 * 60)
    ], JWT_SECRET);

    sendResponse([
        'success' => true,
        'message' => $hasPassword ? 'Google account linked and logged in' : 'Login successful',
        'token' => $token,
        'user' => [
            'id' => $user['userID'],
            'userID' => $user['userID'],
            'email' => $user['email'],
            'name' => $user['name'] ?: $name,
            'learning_level' => $user['learning_level'] ?? 'Beginner',
            'total_xp' => $user['total_xp'] ?? 0,
            'role' => 'user',
            'auth_provider' => 'google',
            'google_linked' => true,
            'profile_pic' => $profilePicBase64
        ],
        'achievements' => $newAchievements
    ]);
} else {
    // SCENARIO 3: Brand new user - Send email info to frontend for registration
    error_log('New user detected with Google: ' . $email . ', google_id: ' . $googleId . ' - redirecting to signup');
    
    // Return user info WITHOUT token - frontend will redirect to signup page
    sendResponse([
        'success' => false,
        'needsRegistration' => true,
        'email' => $email,
        'name' => $name,
        'google_id' => $googleId,
        'message' => 'Please complete registration'
    ]);
}

$conn->close();
?>
