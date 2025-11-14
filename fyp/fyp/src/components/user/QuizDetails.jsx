import React, { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Trophy, Zap, Target, Award } from 'lucide-react';
import axios from 'axios';
import API_BASE_URL from '../../utils/apiConfig';
import '../../styles/QuizDetails.css';

const QuizDetails = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const [quiz, setQuiz] = useState(null);
  const [loading, setLoading] = useState(true);
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
  const [answers, setAnswers] = useState([]);
  const [showExplanation, setShowExplanation] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [results, setResults] = useState(null);
  const [questionCorrectness, setQuestionCorrectness] = useState([]);
  const [questionExplanations, setQuestionExplanations] = useState([]);
  const [showWrongAnswersModal, setShowWrongAnswersModal] = useState(false);
  const [wrongAnswersList, setWrongAnswersList] = useState([]);
  const [startTime, setStartTime] = useState(null);
  const [questionStartTimes, setQuestionStartTimes] = useState([]);
  const [questionTimeTaken, setQuestionTimeTaken] = useState([]);
  
  // Streak tracking
  const [currentStreak, setCurrentStreak] = useState(0);
  const [maxStreak, setMaxStreak] = useState(0);
  const [streakBonus, setStreakBonus] = useState(0);
  const [showStreakBonus, setShowStreakBonus] = useState(false);
  
  // Countdown timer state
  const [countdown, setCountdown] = useState(3);
  
  // Question timer state (time remaining for current question)
  const [timeRemaining, setTimeRemaining] = useState(null);
  const [timePerQuestion, setTimePerQuestion] = useState(null);
  const lastSelectedRef = useRef({});
  const selectedByQuestionIdRef = useRef({});
  const loadedRef = useRef(false);
  const timerPausedRef = useRef(false);
  
  // Leaderboard state
  const [leaderboard, setLeaderboard] = useState([]);
  
  // Toast notification state
  const [toast, setToast] = useState({ show: false, message: '', type: '' });
  
  // Get user data from localStorage - use state so it can update dynamically
  const [user, setUser] = useState(() => {
    const userStr = localStorage.getItem('user');
    return userStr ? JSON.parse(userStr) : null;
  });

  // Listen for user updates from localStorage
  useEffect(() => {
    const handleLevelUpdate = (e) => {
      if (e.detail) {
        setUser(e.detail);
      }
    };
    
    const loadUserFromStorage = () => {
      const userStr = localStorage.getItem('user');
      if (userStr) {
        setUser(JSON.parse(userStr));
      }
    };
    
    window.addEventListener('userLevelUpdated', handleLevelUpdate);
    const interval = setInterval(loadUserFromStorage, 2000);
    
    return () => {
      window.removeEventListener('userLevelUpdated', handleLevelUpdate);
      clearInterval(interval);
    };
  }, []);

  const showToast = (message, type = 'success') => {
    setToast({ show: true, message, type });
    setTimeout(() => {
      setToast({ show: false, message: '', type: '' });
    }, 3000);
  };

  // Helper function to finalize time for a specific question
  const finalizeQuestionTime = (questionIndex) => {
    setQuestionTimeTaken(prev => {
      const next = [...prev];
      const startTime = questionStartTimes[questionIndex];
      if (startTime !== null && startTime !== undefined) {
        let elapsed = Math.floor((Date.now() - startTime) / 1000);
        if (timePerQuestion) {
          elapsed = Math.min(elapsed, timePerQuestion);
        }
        next[questionIndex] = (prev[questionIndex] || 0) + elapsed;
      }
      return next;
    });
    setQuestionStartTimes(prev => {
      const next = [...prev];
      next[questionIndex] = null;
      return next;
    });
  };

  const checkAnswer = async (quizQuestionID, selectedID, options = {}) => {
    const { updateState = true, questionIndex } = options;
    try {
      const response = await axios.post(`${API_BASE_URL}/check-quiz-answer.php`, {
        quizQuestionID,
        selectedID
      });
      const data = response.data;
      if (data?.error) {
        console.error('Check answer error:', data.error);
        return null;
      }
      const isCorrect = data?.isCorrect === 1 || data?.isCorrect === true;
      const explanation = data?.explanation || '';

      if (updateState && typeof questionIndex === 'number') {
        console.log(`💾 Storing Q${questionIndex + 1} result: ${isCorrect ? 'CORRECT ✅' : 'WRONG ❌'} - Answer: ${selectedID}`);
        setQuestionCorrectness(prev => {
          const next = [...prev];
          next[questionIndex] = isCorrect;
          return next;
        });
        setQuestionExplanations(prev => {
          const next = [...prev];
          next[questionIndex] = explanation;
          return next;
        });
      }
      return { ...data, isCorrect, explanation };
    } catch (err) {
      console.error('Check answer error:', err);
      return null;
    }
  };

  useEffect(() => {
    // Prevent duplicate fetches within the same mount, but allow replays/reloads
    if (loadedRef.current) {
      return;
    }
    loadedRef.current = true;
    fetchQuizDetails();
    setStartTime(Date.now());
  }, [id]);
  
  const fetchLeaderboard = async () => {
    try {
      const response = await axios.get(`${API_BASE_URL}/quiz-leaderboard.php?quizID=${id}`);
      if (Array.isArray(response.data)) {
        setLeaderboard(response.data);
      }
    } catch (err) {
      console.error('Failed to fetch leaderboard:', err);
      // Fail silently - leaderboard is optional
    }
  };
  
  // Timer countdown effect
  useEffect(() => {
    const currentAnswered = typeof questionCorrectness[currentQuestionIndex] === 'boolean';
    if (timerPausedRef.current) {
      return; // pause countdown while checking answer / showing feedback
    }
    if (timeRemaining === null || timeRemaining <= 0 || currentAnswered) {
      return; // Don't countdown if no timer, time's up, or question already answered
    }
    
    const timerInterval = setInterval(() => {
      setTimeRemaining((prev) => {
        if (prev <= 1) {
          // Time's up! Auto-submit current question as incorrect
          clearInterval(timerInterval);
          handleTimeUp();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    
    return () => clearInterval(timerInterval);
  }, [timeRemaining, questionCorrectness, currentQuestionIndex]);
  
  const handleTimeUp = () => {
    // Mark current question as incorrect and auto-advance
    if (!quiz || !quiz.questions || currentQuestionIndex >= quiz.questions.length) {
      return;
    }
    
    const currentQuestion = quiz.questions[currentQuestionIndex];
    
    // ⏱️ STOP TIMER when time runs out
    finalizeQuestionTime(currentQuestionIndex);
    
    // Set as incorrect
    setQuestionCorrectness(prev => {
      const next = [...prev];
      next[currentQuestionIndex] = false;
      return next;
    });
    
    setQuestionExplanations(prev => {
      const next = [...prev];
      next[currentQuestionIndex] = currentQuestion.explanation || 'Time ran out! Remember to answer more quickly next time.';
      return next;
    });
    
    // Reset streak
    setCurrentStreak(0);
    
    console.log(`⏰ Q${currentQuestionIndex + 1}: TIME OUT - marked as incorrect`);
    showToast('⏰ Time\'s up! Moving to next question...', 'error');
    
    // Auto-advance after 2 seconds
    setTimeout(() => {
      if (currentQuestionIndex < quiz.questions.length - 1) {
        handleNext();
      } else {
        handleCheckAnswers();
      }
    }, 2000);
  };

  const fetchQuizDetails = async () => {
    try {
      setLoading(true);

      console.log('🔍 Fetching quiz with ID:', id);
      const response = await axios.get(`${API_BASE_URL}/quizzes.php?id=${id}`);
      let data = response.data;
      
      console.log('📦 Full API Response:', data);
      console.log('📦 Response type:', Array.isArray(data) ? 'ARRAY' : 'OBJECT');
      
      // Handle both array and object responses
      if (Array.isArray(data)) {
        console.log('⚠️ API returned array instead of object, extracting first element');
        data = data.length > 0 ? data[0] : null;
      }
      
      if (!data) {
        throw new Error('Quiz not found');
      }
      
      console.log('Quiz loaded:', data.title);
      console.log('Questions:', data.questions?.length || 0);
      
      // Check if quiz has questions
      let questions = Array.isArray(data.questions) ? data.questions : [];
      if (questions.length === 0) {
        showToast('This quiz has no questions yet. Please try another quiz.', 'error');
        setQuiz(data);
        setLoading(false);
        return;
      }
      
      // 🎲 RANDOMLY SELECT 10 QUESTIONS
      const totalQuestions = questions.length;
      if (totalQuestions > 10) {
        // Shuffle questions using Fisher-Yates algorithm
        const shuffled = [...questions];
        for (let i = shuffled.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
        }
        questions = shuffled.slice(0, 10);
        console.log(`🎲 Randomly selected 10 out of ${totalQuestions} questions`);
      }
      
      data.questions = questions;
      setQuiz(data);
      const length = questions.length;
      setAnswers(Array.from({ length }, () => ''));
      setQuestionCorrectness(Array.from({ length }, () => null));
      setQuestionExplanations(Array.from({ length }, () => ''));
      setWrongAnswersList([]);
      setShowWrongAnswersModal(false);
      setResults(null);
      setSubmitted(false);
      
      // Reset streak
      setCurrentStreak(0);
      setMaxStreak(0);
      setStreakBonus(0);
      
      const startTimes = Array.from({ length }, () => null);
      startTimes[0] = Date.now();
      setQuestionStartTimes(startTimes);
      
      setQuestionTimeTaken(Array.from({ length }, () => 0));
      setShowExplanation(false);
      
      // Calculate time per question if timeLimit exists (timeLimit is in SECONDS)
      if (data.timeLimit && data.timeLimit > 0) {
        const timeLimitInSeconds = data.timeLimit; // Already in seconds!
        const calculatedTimePerQuestion = Math.max(1, Math.floor(timeLimitInSeconds / length));
        setTimePerQuestion(calculatedTimePerQuestion);
        setTimeRemaining(calculatedTimePerQuestion);
        console.log(`⏱️ Time per question: ${calculatedTimePerQuestion} seconds (${data.timeLimit}s total ÷ ${length} questions)`);
      } else {
        setTimePerQuestion(null);
        setTimeRemaining(null);
      }
    } catch (err) {
      showToast('Failed to load quiz', 'error');
      console.error('Fetch error:', err);
      setQuiz(null);
    } finally {
      setLoading(false);
    }
  };

  const handleAnswerChange = async (index, value) => {
    if (!quiz || !quiz.questions) {
      return;
    }

    const question = quiz.questions[index];
    if (!question || index < 0 || index >= answers.length) {
      return;
    }

    const questionId = question?.quizQuestionID || question?.id;
    if (!questionId) {
      console.error('No quizQuestionID found in question:', question);
      return;
    }

    if (questionStartTimes[index] == null) {
      setQuestionStartTimes(prev => {
        const next = [...prev];
        next[index] = Date.now();
        return next;
      });
    }

    setAnswers(prev => {
      const next = [...prev];
      next[index] = value;
      return next;
    });
    // Keep an immediate ref copy to avoid React state lag in summary
    lastSelectedRef.current[index] = value;
    selectedByQuestionIdRef.current[questionId] = value;

    const hasOptions = Array.isArray(question?.options) && question.options.length > 0;

    // For quizzes - always check answer instantly (Kahoot style)
    if (hasOptions && value && questionId) {
      // ⏱️ STOP TIMER IMMEDIATELY when answer is selected (before network)
      if (index === currentQuestionIndex) {
        timerPausedRef.current = true; // pause countdown while showing feedback
      }
      finalizeQuestionTime(index);

      const result = await checkAnswer(questionId, value, { updateState: true, questionIndex: index });
      
      if (result) {
        if (result.isCorrect) {
          // ✨ STREAK LOGIC - Increment streak
          const newStreak = currentStreak + 1;
          setCurrentStreak(newStreak);
          
          // Update max streak
          if (newStreak > maxStreak) {
            setMaxStreak(newStreak);
          }
          
          // Calculate bonus points based on streak
          let bonus = 0;
          if (newStreak >= 3 && newStreak < 5) bonus = 1;
          else if (newStreak >= 5 && newStreak < 7) bonus = 2;
          else if (newStreak >= 7) bonus = 3;
          
          if (bonus > 0) {
            setStreakBonus(prev => prev + bonus);
            setShowStreakBonus(true);
            setTimeout(() => setShowStreakBonus(false), 800);
          }
        } else {
          //BREAK STREAK
          setCurrentStreak(0); // Reset streak
          
          const explanationMessage = result.explanation || 'That answer is incorrect.';
          setQuestionExplanations(prev => {
            const next = [...prev];
            next[index] = explanationMessage;
            return next;
          });
        }
        
        // 🎮 KAHOOT STYLE: Auto-advance to next question after showing feedback
        if (index === currentQuestionIndex) {
          // Start countdown from 3
          setCountdown(3);
          
          // Countdown timer (3, 2, 1, 0)
          const countdownInterval = setInterval(() => {
            setCountdown((prev) => {
              if (prev <= 1) {
                clearInterval(countdownInterval);
                return 0;
              }
              return prev - 1;
            });
          }, 1000);
          
          // Wait 3 seconds to show feedback, then auto-advance
          setTimeout(() => {
            clearInterval(countdownInterval);
            if (currentQuestionIndex < quiz.questions.length - 1) {
              handleNext();
            } else {
              // Last question - show results after ensuring state is updated
              // Use setTimeout(0) to ensure state updates have completed
              setTimeout(() => {
                handleCheckAnswers();
              }, 0);
            }
          }, 3000);
        }
      }
    }
  };

  const handleNext = () => {
    if (currentQuestionIndex < quiz.questions.length - 1) {
      finalizeQuestionTime(currentQuestionIndex);
      const nextIndex = currentQuestionIndex + 1;
      setCurrentQuestionIndex(nextIndex);
      timerPausedRef.current = false; // resume countdown for next question
      setShowExplanation(false);
      setQuestionStartTimes(prev => {
        const next = [...prev];
        if (next[nextIndex] === null) {
          next[nextIndex] = Date.now();
        }
        return next;
      });
      
      // Reset timer for next question
      if (timePerQuestion) {
        setTimeRemaining(timePerQuestion);
      }
    }
  };

  const handlePrevious = () => {
    if (currentQuestionIndex > 0) {
      finalizeQuestionTime(currentQuestionIndex);
      const prevIndex = currentQuestionIndex - 1;
      setCurrentQuestionIndex(prevIndex);
      setShowExplanation(false);
      setQuestionStartTimes(prev => {
        const next = [...prev];
        if (next[prevIndex] === null) {
          next[prevIndex] = Date.now();
        }
        return next;
      });
    }
  };

  const handleJumpToQuestion = (index) => {
    finalizeQuestionTime(currentQuestionIndex);
    setCurrentQuestionIndex(index);
    setShowExplanation(false);
    setQuestionStartTimes(prev => {
      const next = [...prev];
      if (next[index] === null) {
        next[index] = Date.now();
      }
      return next;
    });
  };

  const handleCheckAnswers = async () => {
    if (!quiz || !quiz.questions) {
      return;
    }

    try {
      finalizeQuestionTime(currentQuestionIndex);
      
      setSubmitting(true);
      setWrongAnswersList([]);
      setShowWrongAnswersModal(false);
      const totalQuestions = quiz.questions.length;
      const newCorrectness = [...questionCorrectness];
      const newExplanations = [...questionExplanations];

      if (newCorrectness.length < totalQuestions) {
        newCorrectness.push(...Array.from({ length: totalQuestions - newCorrectness.length }, () => null));
      }
      if (newExplanations.length < totalQuestions) {
        newExplanations.push(...Array.from({ length: totalQuestions - newExplanations.length }, () => ''));
      }
      const wrongAnswers = [];
      let correctCount = 0;
      let accumulatedScore = 0;
      let totalPossibleScore = 0;

      for (let index = 0; index < quiz.questions.length; index += 1) {
        const question = quiz.questions[index];
        const questionId = question?.quizQuestionID || question?.id;
        const userAnswer = (answers[index] || lastSelectedRef.current[index] || selectedByQuestionIdRef.current[questionId] || '');
        const hasOptions = Array.isArray(question?.options) && question.options.length > 0;
        const marks = Number(question.marks) || 0;
        totalPossibleScore += marks;

        let isCorrect = false;
        let explanation = (questionExplanations[index] ?? '') || question.explanation || '';

        if (hasOptions) {
          // Use already-checked correctness if available (from instant feedback)
          if (typeof questionCorrectness[index] === 'boolean') {
            isCorrect = questionCorrectness[index];
            explanation = questionExplanations[index] || explanation;
            console.log(`✅ Q${index + 1}: Using cached result - ${isCorrect ? 'CORRECT' : 'WRONG'}`);
          } else if (questionId && userAnswer) {
            // Only check if not already checked
            console.log(`🔍 Q${index + 1}: Re-checking answer - questionId: ${questionId}, answer: ${userAnswer}`);
            const result = await checkAnswer(questionId, userAnswer, { updateState: false, questionIndex: index });
            isCorrect = result?.isCorrect ?? false;
            explanation = result?.explanation || explanation;
            console.log(`📝 Q${index + 1}: Check result - ${isCorrect ? 'CORRECT' : 'WRONG'}`);
          } else {
            isCorrect = false;
            console.log(`❌ Q${index + 1}: No answer provided`);
          }
        }
  
        newCorrectness[index] = isCorrect;
        newExplanations[index] = explanation;
  
        if (isCorrect) {
          correctCount += 1;
          accumulatedScore += marks;
          if (index === currentQuestionIndex) {
            setShowExplanation(false);
          }
        } else {
          const selectedOption = hasOptions
            ? question.options.find(opt => opt.id === userAnswer)
            : null;
          const selectedText = hasOptions
            ? (selectedOption ? `${selectedOption.label}. ${selectedOption.text}` : 'No option selected')
            : ((userAnswer || '').trim() || 'No answer provided');
          const correctOption = hasOptions
            ? question.options.find(opt => opt.label === question.correctAnswer || opt.id === question.correctAnswer)
            : null;
          const correctText = hasOptions
            ? (correctOption ? `${correctOption.label}. ${correctOption.text}` : `Option ${question.correctAnswer || 'N/A'}`)
            : ((question.correctAnswer || '').trim() || 'Refer to the explanation.');
  
          wrongAnswers.push({
            questionId,
            index,
            question: question.questionText,
            selected: selectedText,
            correct: correctText,
            explanation: explanation || 'Review the explanation for more details.'
          });
  
          if (index === currentQuestionIndex) {
            setShowExplanation(true);
          }
        }
      }
  
      setQuestionCorrectness(newCorrectness);
      setQuestionExplanations(newExplanations);
  
      const percentage = totalQuestions > 0 ? Number(((correctCount / totalQuestions) * 100).toFixed(2)) : 0;
  
      setResults({
        correctCount,
        totalQuestions,
        score: accumulatedScore,
        totalScore: totalPossibleScore,
        percentage
      });

      const submissionSucceeded = await performSubmission({ skipLoadingToggle: true, suppressToast: true });

      if (!submissionSucceeded) {
        showToast('We could not save your attempt. Please try again.', 'error');
      }
  
      // Always show modal for Kahoot-style summary
      setWrongAnswersList(wrongAnswers);
      setShowWrongAnswersModal(true);
      
      // Fetch leaderboard
      fetchLeaderboard();
      
      if (wrongAnswers.length > 0) {
        showToast(`Review ${wrongAnswers.length} incorrect answer(s).`, 'error');
      } else if (submissionSucceeded) {
        showToast('Perfect! All answers are correct!', 'success');
      }
    } catch (err) {
      console.error('Check answers error:', err);
      showToast('Failed to check answers. Please try again.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const performSubmission = async (options = {}) => {
    const { skipLoadingToggle = false, suppressToast = false } = options;

    if (!quiz) {
      return false;
    }

    try {
      if (!skipLoadingToggle) {
        setSubmitting(true);
      }

      const userStr = localStorage.getItem('user');
      if (!userStr) {
        showToast('User not found. Please login again.', 'error');
        return false;
      }

      const user = JSON.parse(userStr);
      const userId = user.userID || user.id;
      if (!userId) {
        showToast('User data incomplete. Please login again.', 'error');
        return false;
      }
      
      // Use current questionTimeTaken (timer already stopped when answer was selected)
      // Ensure the last question time is included even if state hasn't flushed yet
      const finalTimeTaken = [...questionTimeTaken];
      const pendingStart = questionStartTimes[currentQuestionIndex];
      if (pendingStart !== null && pendingStart !== undefined) {
        let elapsed = Math.floor((Date.now() - pendingStart) / 1000);
        if (timePerQuestion) {
          elapsed = Math.min(elapsed, timePerQuestion);
        }
        finalTimeTaken[currentQuestionIndex] = (finalTimeTaken[currentQuestionIndex] || 0) + elapsed;
      }
      const totalTimeTaken = finalTimeTaken.reduce((sum, time) => sum + (time || 0), 0);

      const answersData = {};
      quiz.questions.forEach((question, idx) => {
        const questionId = question?.quizQuestionID || question?.id;
        if (!questionId) {
          return;
        }

        const questionTime = finalTimeTaken[idx] || 0;
        const selectedValue = (answers[idx] || lastSelectedRef.current[idx] || selectedByQuestionIdRef.current[questionId] || '');

        answersData[questionId] = {
          selectedID: selectedValue !== undefined && selectedValue !== null ? selectedValue : '',
          timeTaken: questionTime
        };
      });

      const submissionPayload = {
        userID: userId,
        quizID: id,
        answers: answersData,
        timeTaken: totalTimeTaken,
        streakBonus: streakBonus // Include streak bonus for XP calculation
      };

      console.log('Time Tracking Summary:');
      let calculatedSum = 0;
      quiz.questions.forEach((question, idx) => {
        const time = finalTimeTaken[idx] || 0;
        calculatedSum += time;
        console.log(`  Q${idx + 1}: ${time} seconds`);
      });
      console.log(` Total: ${totalTimeTaken} seconds (Sum: ${calculatedSum}s)`);
      console.log(' Times match:', totalTimeTaken === calculatedSum);
      console.log('Submitting quiz payload:', submissionPayload);

      const response = await axios.post(`${API_BASE_URL}/submit-quiz.php`, submissionPayload);

      console.log('Submission response:', response.data);

      if (response.data.success) {
        if (!suppressToast) {
          const totalWithBonus = response.data.totalPoints ?? ((response.data.score || 0) + (response.data.streakBonus ?? 0));
          showToast(`Submitted! Total Points: ${totalWithBonus} | XP Earned: ${response.data.xpEarned} 🎉`, 'success');
        }
        // Show level up notification if user leveled up
        if (response.data.levelUp && response.data.levelUp.newLevel) {
          // Update localStorage with new level
          const updatedUser = { ...user, learning_level: response.data.levelUp.newLevel };
          localStorage.setItem('user', JSON.stringify(updatedUser));
          setUser(updatedUser); // Update state so UI refreshes immediately
          
          // Dispatch custom event to notify UserTopBar to update
          window.dispatchEvent(new CustomEvent('userLevelUpdated', { detail: updatedUser }));
          
          setTimeout(() => {
            showToast(`🎊 Level Up! You've reached ${response.data.levelUp.newLevel} level! 🎊`, 'success');
          }, 1000);
        }
        setSubmitted(true);
        // Merge backend response with frontend results (keep correct totalQuestions)
        setResults(prev => ({
          ...response.data,
          correctCount: prev?.correctCount ?? response.data.correctCount,
          totalQuestions: quiz.questions.length, // Use actual quiz length, not DB total
          percentage: prev?.percentage ?? response.data.percentage,
          streakBonus: response.data.streakBonus ?? streakBonus,
          totalPoints: response.data.totalPoints ?? ((response.data.score || 0) + (response.data.streakBonus ?? 0))
        }));
        return true;
      }

      if (!suppressToast) {
        showToast(response.data.error || 'Submission failed', 'error');
      }
      return false;
    } catch (err) {
      console.error('Submit quiz error:', err?.response?.data || err.message, err);
      if (!suppressToast) {
        showToast('Failed to submit quiz', 'error');
      }
      console.error('Submit error:', err);
      return false;
    } finally {
      if (!skipLoadingToggle) {
        setSubmitting(false);
      }
    }
  };

  if (loading) {
    return (
      <div className="quiz-loading">
        <div className="quiz-spinner"></div>
        <p className="quiz-loading-text">Loading your quiz...</p>
      </div>
    );
  }

  if (!quiz || !quiz.questions || quiz.questions.length === 0) {
    return (
      <div className="quiz-loading">
        <Trophy size={80} color="white" strokeWidth={1.5} />
        <p className="quiz-loading-text">No Questions Available</p>
        <p style={{color: 'rgba(255,255,255,0.8)', marginTop: '16px', maxWidth: '500px', textAlign: 'center'}}>
          {quiz?.title 
            ? `"${quiz.title}" doesn't have any questions yet.`
            : "This quiz doesn't have any questions yet."}
        </p>
        <button onClick={() => navigate('/quizzes')} className="quiz-nav-btn prev" style={{marginTop: '24px'}}>
          <ChevronLeft size={20} />
          Back to Quizzes
        </button>
        {toast.show && (
          <div className={`quiz-toast quiz-toast-${toast.type}`}>
            <span className="quiz-toast-icon">{toast.type === 'success' ? '✅' : '❌'}</span>
            {toast.message}
          </div>
        )}
      </div>
    );
  }

  const currentQuestion = quiz.questions[currentQuestionIndex];
  const totalQuestions = quiz.questions.length;
  const answeredCount = answers.reduce((count, value) => {
    if (value === undefined || value === null) {
      return count;
    }
    if (typeof value === 'string') {
      return value.trim() !== '' ? count + 1 : count;
    }
    return count + 1;
  }, 0);
  const progress = totalQuestions > 0 ? (answeredCount / totalQuestions) * 100 : 0;
  const currentQuestionCorrect = questionCorrectness[currentQuestionIndex];
  const currentExplanation = questionExplanations[currentQuestionIndex] || currentQuestion.explanation;

  // Calculate score
  const correctAnswersCount = questionCorrectness.filter(correct => correct === true).length;

  return (
    <div className="quiz-container">
      {/* Header */}
      <header className="quiz-header">
        <div className="quiz-header-left">
          <button className="quiz-back-btn" onClick={() => navigate('/quizzes')}>
            <ChevronLeft size={20} />
            Exit Quiz
          </button>
          <div className="quiz-title-badge">{quiz?.title || 'Quiz'}</div>
        </div>
        
        {/* Progress Dots - Center */}
        <div className="quiz-progress-dots">
          {quiz.questions.map((_, index) => {
            const isCorrect = questionCorrectness[index];
            const hasBeenAnswered = typeof isCorrect === 'boolean'; // If correctness is set, it's been answered or timed out
            
            return (
              <div
                key={index}
                className={`progress-dot ${index === currentQuestionIndex ? 'current' : ''} ${hasBeenAnswered ? (isCorrect ? 'correct' : 'incorrect') : ''}`}
                title={`Question ${index + 1}`}
              />
            );
          })}
        </div>
        
        <div className="quiz-header-right">
          <div className="quiz-score-display">
            <div className="score-icon">
              <Trophy size={18} />
            </div>
            <div className="score-text">
              <span className="score-label">Score</span>
              <span className="score-value">{correctAnswersCount}/{totalQuestions}</span>
            </div>
          </div>
          
          {/* Timer Display (only if quiz has time limit) */}
          {timePerQuestion && timeRemaining !== null && (
            <div className={`quiz-timer-display ${timeRemaining <= 10 ? 'warning' : ''} ${timeRemaining <= 5 ? 'danger' : ''}`}>
              <span className="timer-icon">⏱️</span>
              <div className="timer-text">
                <span className="timer-label">Time Left</span>
                <span className="timer-value">{timeRemaining}s</span>
              </div>
            </div>
          )}
          
          {/* Streak Display */}
          <div className={`quiz-streak-display ${currentStreak >= 3 ? 'active' : ''}`}>
            <span className="streak-icon">🔥</span>
            <div className="streak-text">
              <span className="streak-label">Streak</span>
              <span className="streak-value">{currentStreak}x</span>
            </div>
            {showStreakBonus && (
              <div className="streak-bonus">+{streakBonus}</div>
            )}
          </div>
          
          <div className="quiz-user-avatar" onClick={() => navigate('/profile')}>
            {user?.name?.charAt(0) || user?.username?.charAt(0) || 'U'}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <div className="quiz-main-content">
        {/* Question Card */}
        <div className="quiz-question-card">
          <div className="quiz-question-header">
            <div className="quiz-question-counter-badge">
              <Target size={18} />
              Question {currentQuestionIndex + 1} of {totalQuestions}
            </div>
            <div className="quiz-question-points">
              <Zap size={20} />
              {currentQuestion.marks} {currentQuestion.marks === 1 ? 'Point' : 'Points'}
            </div>
          </div>

          <h2 className="quiz-question-text">{currentQuestion.questionText}</h2>

          {/* Answer Options - Kahoot Style Grid */}
          <div className="quiz-answers-grid">
            {currentQuestion.options && currentQuestion.options.map((option, idx) => {
              const selectedAnswer = answers[currentQuestionIndex];
              const isSelected = String(selectedAnswer) === String(option.id);
              const isCorrectSelection = typeof currentQuestionCorrect === 'boolean' && isSelected && currentQuestionCorrect;
              const isIncorrectSelection = typeof currentQuestionCorrect === 'boolean' && isSelected && !currentQuestionCorrect;
              const shouldHighlightCorrectOption = currentQuestionCorrect === false && currentQuestion.correctAnswer && option.label === currentQuestion.correctAnswer;
              const isAnswered = typeof currentQuestionCorrect === 'boolean'; // Disable after answering
              
              const optionClassName = [
                'quiz-answer-option',
                isSelected ? 'selected' : '',
                isCorrectSelection ? 'correct' : '',
                isIncorrectSelection ? 'incorrect' : '',
                shouldHighlightCorrectOption ? 'show-correct' : '',
                isAnswered ? 'disabled' : ''
              ].filter(Boolean).join(' ');

              return (
                <button
                  key={idx}
                  className={optionClassName}
                  onClick={() => !isAnswered && handleAnswerChange(currentQuestionIndex, option.id)}
                  disabled={isAnswered}
                >
                  <div className="quiz-option-button">
                    <span className="quiz-option-label">{option.label}</span>
                    <span className="quiz-option-text">{option.text}</span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Feedback */}
          {typeof currentQuestionCorrect === 'boolean' && (
            <div className={`quiz-feedback ${currentQuestionCorrect ? 'correct' : 'incorrect'}`}>
              <div className="quiz-feedback-icon">{currentQuestionCorrect ? '🎉' : '😅'}</div>
              <div className="quiz-feedback-text">
                {currentQuestionCorrect ? 'Awesome! Correct Answer!' : 'Oops! Incorrect Answer'}
              </div>
              {!currentQuestionCorrect && currentExplanation && (
                <div className="quiz-feedback-explanation">{currentExplanation}</div>
              )}
            </div>
          )}
        </div>

        {/* Navigation - Auto-advance message */}
        {typeof currentQuestionCorrect === 'boolean' && (
          <div className="quiz-navigation">
            <div className="quiz-nav-indicator">
              {currentQuestionIndex === quiz.questions.length - 1 ? (
                <>
                  <span className="calculating-spinner"></span>
                  Calculating results...
                </>
              ) : (
                <>
                  <span className="countdown-number">{countdown}</span>
                  <span>Next question in {countdown} {countdown === 1 ? 'second' : 'seconds'}...</span>
                </>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Toast */}
      {toast.show && (
        <div className={`quiz-toast ${toast.type}`}>
          <span className="quiz-toast-icon">{toast.type === 'success' ? '✅' : '❌'}</span>
          {toast.message}
        </div>
      )}

      {/* Quiz Summary Modal - Kahoot Style */}
      {showWrongAnswersModal && (
        <div className="quiz-results-modal">
          <div className="quiz-results-content">
            <div className="quiz-results-header">
              <div className="quiz-results-icon">{results?.percentage >= 70 ? '🎉' : '📚'}</div>
              <h2 className="quiz-results-title">
                {results?.percentage >= 70 ? 'Awesome Job!' : 'Quiz Complete!'}
              </h2>
              <p className="quiz-results-subtitle">Here's your complete summary</p>
            </div>

            <div className="quiz-results-stats">
              <div className="quiz-stat-card">
                <div className="quiz-stat-value">{results?.correctCount || 0}/{results?.totalQuestions || 0}</div>
                <div className="quiz-stat-label">Correct Answers</div>
              </div>
              <div className="quiz-stat-card">
                <div className="quiz-stat-value">{results?.percentage || 0}%</div>
                <div className="quiz-stat-label">Score</div>
              </div>
              <div className="quiz-stat-card">
                <div className="quiz-stat-value">{results?.totalPoints ?? ((results?.score || 0) + (results?.streakBonus ?? streakBonus))}</div>
                <div className="quiz-stat-label">
                  Total Points {((results?.streakBonus ?? streakBonus) > 0) && <span style={{color: '#10b981'}}>+{results?.streakBonus ?? streakBonus} 🔥</span>}
                </div>
              </div>
              <div className="quiz-stat-card">
                <div className="quiz-stat-value">{maxStreak}x</div>
                <div className="quiz-stat-label">Best Streak</div>
              </div>
              <div className="quiz-stat-card">
                <div className="quiz-stat-value">+{results?.xpEarned || 0}</div>
                <div className="quiz-stat-label">XP Gained {streakBonus > 0 && <span style={{fontSize: '10px', color: '#10b981'}}>✨ boosted by streak!</span>}</div>
              </div>
            </div>

            {/* Leaderboard */}
            {leaderboard.length > 0 && (
              <div className="quiz-leaderboard">
                <h3 className="quiz-section-title">🏆 Quiz Leaderboard - Top 10</h3>
                <div className="leaderboard-list">
                  {leaderboard.map((entry) => {
                    const isCurrentUser = entry.userID === user?.userID;
                    return (
                      <div key={entry.rank} className={`leaderboard-item ${isCurrentUser ? 'current-user' : ''}`}>
                        <div className="leaderboard-rank">#{entry.rank}</div>
                        <div className="leaderboard-user">
                          <div className="leaderboard-name">
                            {entry.name || entry.username}
                            {isCurrentUser && <span className="you-badge">You</span>}
                          </div>
                        </div>
                        <div className="leaderboard-score">{entry.score} pts</div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* All Questions Summary */}
            <div className="quiz-all-answers">
              <h3 className="quiz-section-title">📋 All Questions Review</h3>
              {quiz.questions.map((question, idx) => {
                const isCorrect = questionCorrectness[idx];
                const qid = question.quizQuestionID || question.id;
                const userAnswer = (answers[idx] || lastSelectedRef.current[idx] || selectedByQuestionIdRef.current[qid] || '');
                const userOption = question.options?.find(opt => String(opt.id) === String(userAnswer));
                const correctOption = question.options?.find(opt => opt.label === question.correctAnswer);
                
                return (
                  <div key={idx} className={`quiz-answer-summary ${isCorrect ? 'correct-summary' : 'incorrect-summary'}`}>
                    <div className="summary-header">
                      <span className="summary-status">{isCorrect ? '✅' : '❌'}</span>
                      <span className="summary-question-num">Question {idx + 1}</span>
                    </div>
                    <div className="summary-question-text">{question.questionText}</div>
                    <div className="summary-answers">
                      <div className="summary-answer-row">
                        <strong>Your Answer:</strong> 
                        <span className={isCorrect ? 'answer-correct' : 'answer-wrong'}>
                          {userOption ? `${userOption.label}. ${userOption.text}` : 'Not answered'}
                        </span>
                      </div>
                      {!isCorrect && correctOption && (
                        <div className="summary-answer-row">
                          <strong>Correct Answer:</strong>
                          <span className="answer-correct">{correctOption.label}. {correctOption.text}</span>
                        </div>
                      )}
                    </div>
                    {questionExplanations[idx] && (
                      <div className="summary-explanation">
                        <strong>💡 Explanation:</strong> {questionExplanations[idx]}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="quiz-results-actions">
              <button onClick={() => navigate('/quizzes')} className="quiz-results-btn secondary">
                Back to Quizzes
              </button>
              <button 
                onClick={() => {
                  setShowWrongAnswersModal(false);
                  window.location.reload(); // Reload to get new random questions
                }} 
                className="quiz-results-btn primary"
              >
                🔄 Play Again
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const getDifficultyColor = (difficulty) => {
  const normalized = (difficulty || '').toLowerCase();
  
  if (normalized.includes('beginn')) {
    return '#10b981';
  } else if (normalized.includes('intermed')) {
    return '#f59e0b';
  } else if (normalized.includes('advanc')) {
    return '#ef4444';
  }
  return '#6b7280';
};

export default QuizDetails;

