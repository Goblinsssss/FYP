<?php
/**
 * Challenge Tracker Service
 * Updates progress for user challenges when activities are completed
 */

require_once '../config.php';

/**
 * Update challenge progress for a user based on activity type
 * @param mysqli $conn Database connection
 * @param string $userID User ID
 * @param string $activityType Type of activity ('quiz' or 'exercise')
 * @return int Number of challenges updated
 */
function updateChallengeProgress($conn, $userID, $activityType) {
    // Check if task and usertask tables exist
    $taskTableCheck = $conn->query("SHOW TABLES LIKE 'task'");
    $userTaskTableCheck = $conn->query("SHOW TABLES LIKE 'usertask'");
    
    if ($taskTableCheck->num_rows === 0 || $userTaskTableCheck->num_rows === 0) {
        // Tables don't exist, skip challenge tracking
        return 0;
    }
    
    // Get all active in-progress challenges for this user
    $challengesSql = "
        SELECT t.taskID, t.title, t.description, t.taskType, t.targetValue, t.rewardPoints, ut.userTaskID, ut.progressValue, ut.endDate
        FROM task t
        INNER JOIN usertask ut ON t.taskID = ut.taskID
        WHERE ut.userID = ? 
        AND ut.isCompleted = 0
        AND t.isActive = 1
        AND ut.endDate > NOW()
    ";
    
    $stmt = $conn->prepare($challengesSql);
    if (!$stmt) {
        error_log("Challenge tracker: Failed to prepare challenges query: " . $conn->error);
        return 0;
    }
    
    $stmt->bind_param("s", $userID);
    $stmt->execute();
    $result = $stmt->get_result();
    
    $updatedCount = 0;
    
    while ($row = $result->fetch_assoc()) {
        $taskID = $row['taskID'];
        $userTaskID = $row['userTaskID'];
        $title = strtolower($row['title']);
        $description = strtolower($row['description']);
        $currentProgress = (int)$row['progressValue'];
        $targetValue = (int)$row['targetValue'];
        $rewardPoints = (int)$row['rewardPoints'];
        
        // Determine if this challenge should be incremented based on activity
        $shouldIncrement = false;
        
        // Check for quiz-related challenges
        if ($activityType === 'quiz') {
            // Check if title or description contains quiz-related keywords
            if (stripos($title, 'quiz') !== false || stripos($description, 'quiz') !== false) {
                $shouldIncrement = true;
            }
        }
        
        // Check for exercise-related challenges
        if ($activityType === 'exercise') {
            // Check if title or description contains exercise-related keywords
            if (stripos($title, 'exercise') !== false || stripos($description, 'exercise') !== false) {
                $shouldIncrement = true;
            }
        }
        
        // Skip login streak challenges (handled by login logic)
        if (stripos($title, 'login') !== false || stripos($title, 'streak') !== false ||
            stripos($description, 'login') !== false || stripos($description, 'streak') !== false) {
            $shouldIncrement = false;
        }
        
        if ($shouldIncrement) {
            // Increment progress
            $newProgress = $currentProgress + 1;
            
            // Check if challenge is completed after incrementing
            $isCompleted = ($newProgress >= $targetValue) ? 1 : 0;
            
            $updateStmt = $conn->prepare("UPDATE usertask SET progressValue = ?, isCompleted = ? WHERE userTaskID = ?");
            if ($updateStmt) {
                $updateStmt->bind_param("iis", $newProgress, $isCompleted, $userTaskID);
                $updateStmt->execute();
                $updateStmt->close();
                $updatedCount++;
                
                error_log("Challenge tracker: Updated user {$userID} challenge {$taskID} progress from {$currentProgress} to {$newProgress}");
                
                // Award XP if challenge is completed
                if ($isCompleted && $rewardPoints > 0) {
                    $xpStmt = $conn->prepare("UPDATE users SET total_xp = total_xp + ? WHERE userID = ?");
                    if ($xpStmt) {
                        $xpStmt->bind_param("is", $rewardPoints, $userID);
                        $xpStmt->execute();
                        $xpStmt->close();
                        
                        error_log("Challenge tracker: Awarded {$rewardPoints} XP to user {$userID} for completing challenge {$taskID}");
                        
                        // Check if user levels up after gaining XP from challenge
                        require_once '../services/proficiency-checker.php';
                        $levelUp = checkAndUpdateProficiency($conn, $userID);
                        if ($levelUp) {
                            error_log("Challenge tracker: User {$userID} leveled up to {$levelUp['newLevel']} after completing challenge {$taskID}");
                        }
                    }
                }
            }
        }
    }
    
    $stmt->close();
    
    return $updatedCount;
}

?>

