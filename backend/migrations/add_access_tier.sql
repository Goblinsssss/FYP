-- Add accessTier column to grammarexercise table
-- This column will store: 'free', 'premium', or 'pro'
-- Default is 'free' for backward compatibility

ALTER TABLE grammarexercise 
ADD COLUMN accessTier VARCHAR(20) DEFAULT 'free' 
AFTER isArchive;

-- Update existing exercises to have 'free' tier
UPDATE grammarexercise 
SET accessTier = 'free' 
WHERE accessTier IS NULL;

-- Set test exercise (EXERAA00029) to 'free' if exists
UPDATE grammarexercise 
SET accessTier = 'free' 
WHERE exerciseID = 'EXERAA00029';
