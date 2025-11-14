<?php
require_once '../cors.php';  // Include CORS headers
require_once '../config.php';
require_once '../jwt.php';
require_once '../services/achievement-checker.php';

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    sendError('Method not allowed', 405);
}

$data = getJsonInput();
$email = $data['email'] ?? '';
$password = $data['password'] ?? '';

// Basic validation
if (empty($email) || empty($password)) {
    sendError('Email and password are required', 400);
}

if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
    sendError('Invalid email format', 400);
}

$conn = getDBConnection();

// Ensure security columns exist for lockout
function ensureSecurityColumns($conn, $table) {
    $columns = [];
    $res = $conn->query("SHOW COLUMNS FROM `$table`");
    if ($res) {
        while ($row = $res->fetch_assoc()) {
            $columns[$row['Field']] = true;
        }
    }
    if (!isset($columns['failed_attempts'])) {
        $conn->query("ALTER TABLE `$table` ADD COLUMN `failed_attempts` INT NOT NULL DEFAULT 0");
    }
    if (!isset($columns['locked_until'])) {
        $conn->query("ALTER TABLE `$table` ADD COLUMN `locked_until` DATETIME NULL DEFAULT NULL");
    }
}

ensureSecurityColumns($conn, 'users');
ensureSecurityColumns($conn, 'admin');

// Ensure admin role column exists
$adminCols = [];
$res = $conn->query("SHOW COLUMNS FROM admin");
if ($res) {
    while ($row = $res->fetch_assoc()) {
        $adminCols[$row['Field']] = true;
    }
}
if (!isset($adminCols['role'])) {
    $conn->query("ALTER TABLE admin ADD COLUMN `role` ENUM('super_admin', 'admin') NOT NULL DEFAULT 'admin'");
}
if (!isset($adminCols['lastLogin'])) {
    $conn->query("ALTER TABLE admin ADD COLUMN `lastLogin` DATETIME NULL DEFAULT NULL");
}

// Helpers for lockout handling with exponential backoff
function isLocked($row) {
    if (!$row) return false;
    if (empty($row['locked_until'])) return false;
    try {
        $lockedUntil = new DateTime($row['locked_until']);
        $now = new DateTime();
        // If current time is BEFORE locked_until, still locked
        return $now < $lockedUntil;
    } catch (Exception $e) {
        return false;
    }
}

/**
 * Check if lockout has expired and clear ONLY locked_until (keep failed_attempts!)
 * Returns true if not locked or lockout expired, false if still locked
 */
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
            error_log("Lockout expired for $idField $id. DB comparison: NOW() >= locked_until ({$row['locked_until']}). Clearing locked_until ONLY (keeping failed_attempts).");
            // IMPORTANT: Only clear locked_until, NOT failed_attempts
            // This allows attempts to continue: 3→4→5→6 (lock again at 6)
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

/**
 * Calculate exponential backoff lockout time based on failed attempts
 * 1st failure: 30 seconds
 * 2nd failure: 60 seconds (30 * 2)
 * 3rd failure: 120 seconds (60 * 2)
 * 4th failure: 240 seconds (120 * 2)
 * And so on... doubling each time
 */
function getExponentialLockoutSeconds($attempts) {
    // Start with 30 seconds for first attempt
    $baseSeconds = 30;
    $lockSeconds = $baseSeconds * pow(2, $attempts - 1);
    return (int)$lockSeconds;
}

function registerFailedAttempt($conn, $table, $idField, $row) {
    $currentAttempts = (int)($row['failed_attempts'] ?? 0);
    $nextAttempts = $currentAttempts + 1;
    
    // Log for debugging
    error_log("Failed attempt for user {$row[$idField]}: Current=$currentAttempts, Next=$nextAttempts");
    
    // IMPORTANT: Lock every 3 attempts (3, 6, 9, 12, ...)
    // Calculate which "round" this is: 1-3 = round 1, 4-6 = round 2, etc.
    $shouldLock = ($nextAttempts % 3 == 0);
    
    if ($shouldLock) {
        // Calculate which lock cycle this is: 3rd = 1st lock, 6th = 2nd lock, 9th = 3rd lock
        $lockCycle = $nextAttempts / 3;
        
        // Calculate lockout time: 1st lock = 30s, 2nd lock = 60s, 3rd lock = 120s
        $lockSeconds = getExponentialLockoutSeconds($lockCycle);
        
        error_log("  Locking user at attempt $nextAttempts (lock cycle $lockCycle): LockSeconds=$lockSeconds");
        
        // Update with incremented attempts AND lockout time
        $stmt = $conn->prepare("UPDATE `$table` SET failed_attempts = ?, locked_until = DATE_ADD(NOW(), INTERVAL ? SECOND) WHERE `$idField` = ?");
        $stmt->bind_param('iss', $nextAttempts, $lockSeconds, $row[$idField]);
    } else {
        // Just increment attempts, NO lockout yet
        $attemptsUntilLock = 3 - ($nextAttempts % 3);
        error_log("  Warning only: $attemptsUntilLock attempt(s) until next lock");
        
        // Update attempts only, keep locked_until as NULL
        $stmt = $conn->prepare("UPDATE `$table` SET failed_attempts = ? WHERE `$idField` = ?");
        $stmt->bind_param('is', $nextAttempts, $row[$idField]);
    }
    
    $result = $stmt->execute();
    
    if (!$result) {
        error_log("Failed to update attempts for {$row[$idField]}: " . $stmt->error);
    }
    
    $stmt->close();
    
    // Calculate what NEXT lock will be
    $nextLockCycle = ceil(($nextAttempts + 1) / 3);
    $nextLockSeconds = getExponentialLockoutSeconds($nextLockCycle);
    
    return [
        'locked' => $shouldLock,
        'attempts' => $nextAttempts,
        'seconds' => $shouldLock ? $lockSeconds : $nextLockSeconds,
        'minutes' => $shouldLock ? round($lockSeconds / 60, 2) : round($nextLockSeconds / 60, 2)
    ];
}

function clearLockout($conn, $table, $idField, $id) {
    $zero = 0;
    $stmt = $conn->prepare("UPDATE `$table` SET failed_attempts = ?, locked_until = NULL WHERE `$idField` = ?");
    $stmt->bind_param('is', $zero, $id);
    $stmt->execute();
    $stmt->close();
}

// Check admin table first
$stmt = $conn->prepare('SELECT * FROM admin WHERE email = ?');
$stmt->bind_param('s', $email);
$stmt->execute();
$result = $stmt->get_result();

if ($result->num_rows > 0) {
    $user = $result->fetch_assoc();
    
    // Super admin is immune to lockout
    $isSuperAdmin = ($user['role'] ?? 'admin') === 'super_admin';
    
    // Check and clear expired lockout first (only for non-super admins)
    if (!$isSuperAdmin && !clearExpiredLockout($conn, 'admin', 'adminID', $user['adminID'], $user)) {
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
    
    if (password_verify($password, $user['password'])) {
        // Successful login: clear lockout (only for non-super admins who might have had failed attempts)
        if (!$isSuperAdmin) {
            clearLockout($conn, 'admin', 'adminID', $user['adminID']);
        }
        
        // Update lastLogin
        $updateStmt = $conn->prepare("UPDATE admin SET lastLogin = NOW() WHERE adminID = ?");
        $updateStmt->bind_param('s', $user['adminID']);
        $updateStmt->execute();
        $updateStmt->close();
        
        $token = generateJWT([
            'id' => $user['adminID'],
            'email' => $user['email'],
            'name' => $user['name'] ?? 'Admin',
            'role' => $user['role'] ?? 'admin',
            'exp' => time() + (24 * 60 * 60) // 24 hours
        ], JWT_SECRET);
        
        sendResponse([
            'success' => true,
            'message' => 'Login successful',
            'token' => $token,
            'user' => [
                'id' => $user['adminID'],
                'email' => $user['email'],
                'name' => $user['name'] ?? 'Admin',
                'role' => $user['role'] ?? 'admin',
                'auth_provider' => 'local'
            ]
        ]);
    } else {
        // Failed login: only apply lockout to non-super admins
        if (!$isSuperAdmin) {
            $resLock = registerFailedAttempt($conn, 'admin', 'adminID', $user);
            sendError('Invalid email or password. Attempt ' . $resLock['attempts'] . ': Account will be locked for ' . ceil($resLock['seconds']) . ' seconds on next failed attempt.', 401);
        } else {
            // Super admin gets simple error without lockout
            sendError('Invalid email or password.', 401);
        }
    }
}

// Check users table
$stmt = $conn->prepare('SELECT * FROM users WHERE email = ?');
$stmt->bind_param('s', $email);
$stmt->execute();
$result = $stmt->get_result();

if ($result->num_rows === 0) {
    sendError('Invalid email or password', 401);
}

$user = $result->fetch_assoc();

// Check if this is a Gmail user (no password)
if (empty($user['password'])) {
    sendError('Please use Google Sign In for this account', 401);
}

// Check and clear expired lockout first
if (!clearExpiredLockout($conn, 'users', 'userID', $user['userID'], $user)) {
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

if (password_verify($password, $user['password'])) {
    // Successful login: clear lockout and reset failed attempts to 0
    clearLockout($conn, 'users', 'userID', $user['userID']);
    // Update login streak
    // IMPORTANT: Login streak is based on DAILY LOGINS only, NOT challenges
    // Streak increments after 12am (midnight) when user logs in on a new day
    $userID = $user['userID'];
    date_default_timezone_set('Asia/Kuala_Lumpur'); // Ensure correct timezone
    $today = date('Y-m-d'); // Current date (resets at 12am)
    $lastLoginDate = $user['lastLogin'] ? date('Y-m-d', strtotime($user['lastLogin'])) : null;
    $currentStreak = (int)($user['login_streak'] ?? 0);
    
    // Check if last login was yesterday (continuing streak) or today (same day login)
    if ($lastLoginDate === $today) {
        // Already logged in today (before 12am reset), keep streak - don't increment
        $newStreak = $currentStreak;
    } elseif ($lastLoginDate === date('Y-m-d', strtotime('-1 day'))) {
        // Last login was yesterday - continuing streak, increment by 1
        // This happens after 12am when user logs in on a new day
        $newStreak = $currentStreak + 1;
    } elseif ($lastLoginDate !== null && $lastLoginDate < date('Y-m-d', strtotime('-1 day'))) {
        // Streak broken (more than 1 day gap), reset to 1 for today's login
        $newStreak = 1;
    } else {
        // First login ever (no previous login), start streak at 1
        $newStreak = 1;
    }
    
    // Update lastLogin and login_streak
    $updateStmt = $conn->prepare("UPDATE users SET lastLogin = NOW(), login_streak = ? WHERE userID = ?");
    $updateStmt->bind_param('is', $newStreak, $userID);
    $updateStmt->execute();
    $updateStmt->close();
    
    // Check and award achievements (for login streak achievements)
    $newAchievements = checkAndAwardAchievements($conn, $userID);
    
    // Get profile_pic if exists
    $profilePicBase64 = null;
    if ($user['profile_pic']) {
        $profilePicBase64 = 'data:image/jpeg;base64,' . base64_encode($user['profile_pic']);
    }
    
    $token = generateJWT([
        'id' => $user['userID'],
        'email' => $user['email'],
        'name' => $user['name'],
        'role' => 'user',
        'exp' => time() + (24 * 60 * 60) // 24 hours
    ], JWT_SECRET);
    
    sendResponse([
        'success' => true,
        'message' => 'Login successful',
        'token' => $token,
        'user' => [
            'id' => $user['userID'],
            'userID' => $user['userID'],
            'email' => $user['email'],
            'name' => $user['name'],
            'learning_level' => $user['learning_level'] ?? 'Beginner',
            'total_xp' => $user['total_xp'] ?? 0,
            'role' => 'user',
            'auth_provider' => 'local',
            'profile_pic' => $profilePicBase64
        ],
        'achievements' => $newAchievements
    ]);
} else {
    // Failed password verification - register the failed attempt
    $resLock = registerFailedAttempt($conn, 'users', 'userID', $user);
    
    // Fetch updated user data to get new lockout status
    $checkStmt = $conn->prepare('SELECT locked_until FROM users WHERE userID = ?');
    $checkStmt->bind_param('s', $user['userID']);
    $checkStmt->execute();
    $checkResult = $checkStmt->get_result();
    $updatedUser = $checkResult->fetch_assoc();
    $checkStmt->close();
    
    // Check if NOW locked based on updated data
    $isNowLocked = false;
    if (!empty($updatedUser['locked_until'])) {
        // Use SQL to check if locked (avoid timezone issues)
        $checkLockedStmt = $conn->prepare("SELECT CASE WHEN NOW() < ? THEN 1 ELSE 0 END as is_locked");
        $checkLockedStmt->bind_param('s', $updatedUser['locked_until']);
        $checkLockedStmt->execute();
        $lockedCheckResult = $checkLockedStmt->get_result();
        $lockedCheckRow = $lockedCheckResult->fetch_assoc();
        $checkLockedStmt->close();
        
        $isNowLocked = $lockedCheckRow['is_locked'] == 1;
    }
    
    if ($isNowLocked) {
        // Account is now locked - calculate time remaining using SQL
        $timeStmt = $conn->prepare("SELECT TIMESTAMPDIFF(SECOND, NOW(), ?) as seconds_remaining");
        $timeStmt->bind_param('s', $updatedUser['locked_until']);
        $timeStmt->execute();
        $timeResult = $timeStmt->get_result();
        $timeRow = $timeResult->fetch_assoc();
        $timeStmt->close();
        
        $secondsRemaining = max(0, $timeRow['seconds_remaining']);
        sendError('Account locked after ' . $resLock['attempts'] . ' failed attempts. Try again in ' . ceil($secondsRemaining) . ' seconds.', 423);
    } else {
        // Not locked yet - show attempt count and warning
        $attemptsUntilLock = 3 - ($resLock['attempts'] % 3);
        if ($attemptsUntilLock == 3) $attemptsUntilLock = 0; // Just locked, next cycle starts
        
        if ($attemptsUntilLock > 0) {
            sendError('Invalid email or password. Attempt ' . $resLock['attempts'] . '. You have ' . $attemptsUntilLock . ' attempt(s) remaining before account is locked.', 401);
        } else {
            // This shouldn't happen, but just in case
            sendError('Invalid email or password. Attempt ' . $resLock['attempts'] . '.', 401);
        }
    }
}

$conn->close();
?>
