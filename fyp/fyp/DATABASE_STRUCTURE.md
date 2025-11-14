# OurGrammar Database Structure

## Configuration
- **Database Name**: ourgrammar_db
- **Host**: localhost
- **User**: root
- **Password**: (empty)
- **Charset**: utf8mb4

## Main Tables

### 1. `users` Table
- **userID** (Primary Key, varchar(11)) - Unique user identifier
- **name** (varchar(100)) - User's full name
- **email** (varchar(100), Index) - User's email address (unique)
- **password** (varchar(255)) - Hashed password
- **google_id** (varchar(100), Nullable) - Google OAuth ID
- **auth_provider** (varchar(50), Default: 'local') - Authentication method ('local', 'google')
- **profile_pic** (mediumblob, Nullable) - User's profile picture (base64 encoded)
- **total_xp** (int(11), Default: 0) - Total experience points earned
- **learning_level** (varchar(50), Nullable, Default: NULL) - User's current proficiency level ('Beginner', 'Intermediate', 'Advanced', or NULL if not yet determined)
- **isActive** (tinyint(1), Default: 1) - Account active status
- **createdAt** (datetime, Default: current_timestamp()) - Account creation timestamp
- **lastLogin** (datetime, Nullable) - Last login timestamp
- **failed_attempts** (int(11), Default: 0) - Failed login attempts counter
- **locked_until** (datetime, Nullable) - Account lock expiry timestamp
- **login_streak** (int(11), Default: 0) - Consecutive daily login streak
- **subscriptionTier** (enum('free', 'premium', 'pro'), Default: 'free') - User's subscription tier
- **subscriptionEndsAt** (datetime, Nullable) - Subscription expiration date
- **reset_token** (varchar(64), Nullable) - Password reset token
- **reset_token_expiry** (datetime, Nullable) - Reset token expiration timestamp

### 2. `category` Table
- **categoryID** (Primary Key)
- **categoryName** - Name of the grammar category (e.g., "Subject-Verb Agreement", "Prepositions")

### 3. `grammarexercise` Table
- **exerciseID** (Primary Key)
- **title** - Exercise title
- **categoryID** (Foreign Key) - Links to category table
- **difficultyLevel** - (Enum: 'Beginner', 'Intermediate', 'Advanced')
- **exerciseType** - Type of exercise
- **totalScore** - Total points for the exercise
- **adminID** (Foreign Key) - Admin who created the exercise
- **isArchive** - Boolean flag (0/1) for archived status
- **createdAt** - Creation timestamp

### 4. `grammarquestion` Table
- **questionID** (Primary Key)
- **exerciseID** (Foreign Key) - Links to grammarexercise
- **questionText** - The question/prompt
- **correctAnswer** - The correct answer
- **explanation** - Explanation of the correct answer
- **marks** - Points for this question

### 5. `grammaroptions` Table
- **optionID** (Primary Key)
- **questionID** (Foreign Key) - Links to grammarquestion
- **optionLabel** - Label (A, B, C, D, etc.)
- **optionText** - The option text

### 6. `quiz` Table
- **quizID** (Primary Key)
- **title** - Quiz title
- **categoryID** (Foreign Key) - Links to category
- **difficultyLevel** - (Enum: 'Beginner', 'Intermediate', 'Advanced')
- **totalScore** - Total points
- **adminID** (Foreign Key) - Admin who created it
- **isArchive** - Boolean flag
- **createdAt** - Creation timestamp

### 7. `quizquestion` Table
- **quizQuestionID** (Primary Key)
- **quizID** (Foreign Key) - Links to quiz
- **questionText** - Question text
- **correctAnswer** - Correct answer
- **explanation** - Explanation
- **marks** - Points

### 8. `quizoptions` Table
- **optionID** (Primary Key)
- **quizQuestionID** (Foreign Key) - Links to quizquestion
- **optionLabel** - Label
- **optionText** - Option text

### 9. `achievement` Table
- **achievementID** (Primary Key)
- **badgeIcon** - Icon/badge image path
- **adminID** (Foreign Key) - Admin creator
- **createdAt** - Creation timestamp

### 10. `feedback` Table
- **feedbackID** (Primary Key)
- **userID** (Foreign Key) - Links to users
- **message** - Feedback message
- **createdAt** - Submission timestamp

### 11. `admin` Table
- **adminID** (Primary Key)
- **email** - Admin email
- **password** - Hashed password
- **createdAt** - Creation timestamp

## API Endpoints

### Categories
- `GET /backend/api/categories.php` - Get all categories
  - Returns: Array of {categoryID, categoryName}

### Exercises
- `GET /backend/api/exercises.php` - Get all exercises
  - Returns: Array of {exerciseID, title, categoryID, difficultyLevel, exerciseType, totalScore, isArchive, categoryName}
- `GET /backend/api/exercises.php/[ID]` - Get single exercise with questions and options

### Quizzes
- `GET /backend/api/quizzes.php` - Get all quizzes
- `GET /backend/api/quizzes.php/[ID]` - Get single quiz with questions

### Users
- `GET /backend/api/users.php` - Get all users
- `GET /backend/api/users.php/[ID]` - Get single user

## Level Hierarchy
0. **Beginner** - Entry level, all basic exercises accessible
1. **Intermediate** - Medium difficulty, requires completion of beginner level
2. **Advanced** - Highest difficulty, requires completion of intermediate level

Users can only access exercises at their current level and below.

## Key Business Logic
1. **Level-Based Access**: Users can see/access exercises <= their current level
2. **Difficulty Levels**: Beginner → Intermediate → Advanced (in order of progression)
3. **Archive Flag**: isArchive=1 means content is hidden from users
4. **Learning Level Storage**: User's level stored in `users.learning_level` field
5. **Points System**: Users earn points by completing exercises/quizzes
