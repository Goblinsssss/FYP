<?php
/**
 * Achievement Checker Service
 * Checks user progress against achievement requirements and awards achievements
 */

require_once '../config.php';

/**
 * Check and award achievements for a user
 * @param mysqli $conn Database connection
 * @param string $userID User ID to check achievements for
 * @return array Array of newly earned achievements
 */
function checkAndAwardAchievements($conn, $userID) {
    // Get all achievements
    $achievementsStmt = $conn->prepare("SELECT achievementID, requirement FROM achievement");
    if (!$achievementsStmt) {
        error_log("Achievement checker: Failed to prepare achievements query: " . $conn->error);
        return [];
    }
    
    $achievementsStmt->execute();
    $result = $achievementsStmt->get_result();
    $achievements = [];
    while ($row = $result->fetch_assoc()) {
        $achievements[] = $row;
    }
    $achievementsStmt->close();
    
    $newAchievements = [];
    
    foreach ($achievements as $achievement) {
        // Skip if user already has this achievement
        $checkStmt = $conn->prepare("SELECT 1 FROM userachievement WHERE userID = ? AND achievementID = ?");
        if (!$checkStmt) {
            continue;
        }
        $checkStmt->bind_param("ss", $userID, $achievement['achievementID']);
        $checkStmt->execute();
        if ($checkStmt->get_result()->num_rows > 0) {
            $checkStmt->close();
            continue;
        }
        $checkStmt->close();
        
        // Check requirement
        $requirement = strtolower(trim($achievement['requirement']));
        $earned = false;
        
        // Check for "first quiz" achievement
        if (strpos($requirement, 'first quiz') !== false || strpos($requirement, 'complete your first quiz') !== false) {
            $earned = checkFirstQuiz($conn, $userID);
        }
        // Check for "perfect score" or "100%" achievement
        elseif (strpos($requirement, '100%') !== false || strpos($requirement, 'perfect score') !== false) {
            $earned = checkPerfectScore($conn, $userID);
        }
        // Check for quiz attempts count (e.g., "Attempt 5 quizzes")
        elseif (preg_match('/attempt\s+(\d+)\s+quiz/i', $requirement, $matches)) {
            $count = (int)$matches[1];
            $earned = checkQuizAttempts($conn, $userID, $count);
        }
        // Check for login streak (e.g., "Login 7 days in a row")
        elseif (preg_match('/login\s+(\d+)\s+day/i', $requirement, $matches)) {
            $days = (int)$matches[1];
            $earned = checkLoginStreak($conn, $userID, $days);
            if ($earned) {
                awardAchievement($conn, $userID, $achievement['achievementID']);
                $newAchievements[] = $achievement;
            }
        }
        // Check for total XP (e.g., "Earn 1000 XP total")
        elseif (preg_match('/(\d+)\s+xp\s+total/i', $requirement, $matches)) {
            $xp = (int)$matches[1];
            $earned = checkTotalXP($conn, $userID, $xp);
        }
        
        if ($earned) {
            $awarded = awardAchievement($conn, $userID, $achievement['achievementID']);
            if ($awarded) {
                $newAchievements[] = $awarded;
            }
        }
    }
    
    return $newAchievements;
}

/**
 * Check if user has completed their first quiz
 */
function checkFirstQuiz($conn, $userID) {
    $stmt = $conn->prepare("SELECT COUNT(*) as count FROM quizattempt WHERE userID = ?");
    if (!$stmt) {
        return false;
    }
    $stmt->bind_param("s", $userID);
    $stmt->execute();
    $result = $stmt->get_result()->fetch_assoc();
    $stmt->close();
    return ($result['count'] ?? 0) >= 1;
}

/**
 * Check if user has achieved 100% on any quiz
 */
function checkPerfectScore($conn, $userID) {
    // Check if any quiz has 100% (score = 10 for 10 questions, or check percentage)
    $stmt = $conn->prepare("
        SELECT qa.score 
        FROM quizattempt qa 
        WHERE qa.userID = ? AND qa.score = 10
        LIMIT 1
    ");
    if (!$stmt) {
        return false;
    }
    $stmt->bind_param("s", $userID);
    $stmt->execute();
    $result = $stmt->get_result();
    $hasPerfect = $result->num_rows > 0;
    $stmt->close();
    return $hasPerfect;
}

/**
 * Check if user has attempted a certain number of quizzes
 */
function checkQuizAttempts($conn, $userID, $requiredCount) {
    $stmt = $conn->prepare("SELECT COUNT(DISTINCT quizID) as count FROM quizattempt WHERE userID = ?");
    if (!$stmt) {
        return false;
    }
    $stmt->bind_param("s", $userID);
    $stmt->execute();
    $result = $stmt->get_result()->fetch_assoc();
    $stmt->close();
    return ($result['count'] ?? 0) >= $requiredCount;
}

/**
 * Check if user has maintained a login streak
 */
function checkLoginStreak($conn, $userID, $requiredDays) {
    $stmt = $conn->prepare("SELECT login_streak FROM users WHERE userID = ?");
    if (!$stmt) {
        return false;
    }
    $stmt->bind_param("s", $userID);
    $stmt->execute();
    $result = $stmt->get_result()->fetch_assoc();
    $stmt->close();
    return ($result['login_streak'] ?? 0) >= $requiredDays;
}

/**
 * Check if user has reached a certain total XP
 */
function checkTotalXP($conn, $userID, $requiredXP) {
    $stmt = $conn->prepare("SELECT total_xp FROM users WHERE userID = ?");
    if (!$stmt) {
        return false;
    }
    $stmt->bind_param("s", $userID);
    $stmt->execute();
    $result = $stmt->get_result()->fetch_assoc();
    $stmt->close();
    return ($result['total_xp'] ?? 0) >= $requiredXP;
}

/**
 * Award an achievement to a user
 */
function awardAchievement($conn, $userID, $achievementID) {
    // Generate userAchievementID
    $idStmt = $conn->query("SELECT userAchievementID FROM userachievement ORDER BY userAchievementID DESC LIMIT 1");
    $lastID = 'UACHVAA0000';
    if ($idStmt && $idStmt->num_rows > 0) {
        $row = $idStmt->fetch_assoc();
        if ($row && isset($row['userAchievementID'])) {
            $lastID = $row['userAchievementID'];
        }
    }
    // Extract number from UACHVAA0001 format (last 4 digits)
    $number = intval(substr($lastID, -4)) + 1;
    $newID = 'UACHVAA' . str_pad($number, 4, '0', STR_PAD_LEFT);
    
    // Insert into userachievement table
    $insertStmt = $conn->prepare("INSERT INTO userachievement (userAchievementID, userID, achievementID, dateEarned) VALUES (?, ?, ?, NOW())");
    if (!$insertStmt) {
        error_log("Achievement checker: Failed to prepare insert: " . $conn->error);
        return null;
    }
    
    $insertStmt->bind_param("sss", $newID, $userID, $achievementID);
    
    if (!$insertStmt->execute()) {
        error_log("Achievement checker: Failed to insert achievement: " . $insertStmt->error);
        $insertStmt->close();
        return null;
    }
    $insertStmt->close();
    
    // Get achievement details
    $achStmt = $conn->prepare("SELECT * FROM achievement WHERE achievementID = ?");
    if (!$achStmt) {
        return null;
    }
    $achStmt->bind_param("s", $achievementID);
    $achStmt->execute();
    $achievement = $achStmt->get_result()->fetch_assoc();
    $achStmt->close();
    
    if (!$achievement) {
        return null;
    }
    
    // Award XP reward
    if (isset($achievement['xpReward']) && $achievement['xpReward'] > 0) {
        $xpStmt = $conn->prepare("UPDATE users SET total_xp = total_xp + ? WHERE userID = ?");
        if ($xpStmt) {
            $xpStmt->bind_param("is", $achievement['xpReward'], $userID);
            $xpStmt->execute();
            $xpStmt->close();
        }
    }
    
    return $achievement;
}

?>
