<?php
require_once '../config.php';

// Get email from URL parameter
$email = $_GET['email'] ?? null;

if (!$email) {
    die("Usage: ?email=user@example.com\n");
}

$conn = getDBConnection();

// Get user data
$stmt = $conn->prepare("SELECT userID, email, failed_attempts, locked_until FROM users WHERE email = ?");
$stmt->bind_param('s', $email);
$stmt->execute();
$result = $stmt->get_result();

if ($result->num_rows === 0) {
    die("❌ User not found: $email\n");
}

$user = $result->fetch_assoc();
$stmt->close();

echo "=== USER LOCKOUT STATUS ===\n";
echo "Email: " . $user['email'] . "\n";
echo "UserID: " . $user['userID'] . "\n";
echo "Failed Attempts: " . $user['failed_attempts'] . "\n";
echo "Locked Until: " . ($user['locked_until'] ?? 'NULL') . "\n\n";

// Get current database time
$timeResult = $conn->query("SELECT NOW() as now");
$timeRow = $timeResult->fetch_assoc();
echo "Current DB Time: " . $timeRow['now'] . "\n\n";

if ($user['locked_until']) {
    // Check if expired using SQL
    $checkStmt = $conn->prepare("SELECT CASE WHEN NOW() >= ? THEN 1 ELSE 0 END as expired");
    $checkStmt->bind_param('s', $user['locked_until']);
    $checkStmt->execute();
    $checkResult = $checkStmt->get_result();
    $checkRow = $checkResult->fetch_assoc();
    $checkStmt->close();
    
    $isExpired = $checkRow['expired'] == 1;
    
    echo "=== SQL COMPARISON ===\n";
    echo "Query: SELECT CASE WHEN NOW() >= '{$user['locked_until']}' THEN 1 ELSE 0 END\n";
    echo "Result: " . $checkRow['expired'] . "\n";
    echo "Is Expired: " . ($isExpired ? "YES ✅" : "NO 🔒") . "\n\n";
    
    if (!$isExpired) {
        // Calculate time remaining
        $timeStmt = $conn->prepare("SELECT TIMESTAMPDIFF(SECOND, NOW(), ?) as seconds_remaining");
        $timeStmt->bind_param('s', $user['locked_until']);
        $timeStmt->execute();
        $timeResult = $timeStmt->get_result();
        $timeRow = $timeResult->fetch_assoc();
        $timeStmt->close();
        
        echo "=== TIME REMAINING ===\n";
        echo "Seconds: " . $timeRow['seconds_remaining'] . "\n";
        echo "Minutes: " . round($timeRow['seconds_remaining'] / 60, 2) . "\n";
    }
} else {
    echo "✅ NOT LOCKED (locked_until is NULL)\n";
}

$conn->close();
?>
