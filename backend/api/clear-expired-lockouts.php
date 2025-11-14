<?php
require_once '../config.php';

$conn = getDBConnection();

// Find users with expired lockouts (negative seconds)
$result = $conn->query("
    SELECT 
        userID,
        email,
        locked_until,
        TIMESTAMPDIFF(SECOND, NOW(), locked_until) as seconds_remaining
    FROM users 
    WHERE locked_until IS NOT NULL 
      AND NOW() >= locked_until
");

echo "=== CLEARING EXPIRED LOCKOUTS ===\n\n";

if ($result->num_rows === 0) {
    echo "✅ No expired lockouts to clear!\n";
} else {
    echo "Found " . $result->num_rows . " expired lockout(s). Clearing...\n\n";
    
    while ($row = $result->fetch_assoc()) {
        echo "Clearing: " . $row['email'] . "\n";
        echo "  Locked until: " . $row['locked_until'] . "\n";
        echo "  Expired by: " . abs($row['seconds_remaining']) . " seconds\n";
        
        $zero = 0;
        $stmt = $conn->prepare("UPDATE users SET failed_attempts = ?, locked_until = NULL WHERE userID = ?");
        $stmt->bind_param('is', $zero, $row['userID']);
        
        if ($stmt->execute()) {
            echo "  ✅ Cleared!\n\n";
        } else {
            echo "  ❌ Error: " . $stmt->error . "\n\n";
        }
        $stmt->close();
    }
}

// Verify all are cleared
echo "=== VERIFICATION ===\n\n";
$verify = $conn->query("SELECT COUNT(*) as count FROM users WHERE locked_until IS NOT NULL AND NOW() >= locked_until");
$verifyRow = $verify->fetch_assoc();

if ($verifyRow['count'] == 0) {
    echo "✅ All expired lockouts cleared!\n";
} else {
    echo "❌ Still " . $verifyRow['count'] . " expired lockout(s) remaining\n";
}

$conn->close();
?>
