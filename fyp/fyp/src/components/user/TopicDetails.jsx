import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import UserSidebar from './UserSidebar';
import { ChevronLeft, ChevronRight, Lightbulb, CheckCircle, Bell, BookOpen, ArrowLeft} from 'lucide-react';
import axios from 'axios';
import API_BASE_URL from '../../utils/apiConfig';
import '../../styles/TopicDetails.css';

const TopicDetails = ({ onLogout }) => {
  const { id } = useParams();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [exercise, setExercise] = useState(null);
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
  const [questionTimeTaken, setQuestionTimeTaken] = useState([]); // Accumulated time for each question
  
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
    const startTime = questionStartTimes[questionIndex];
    if (startTime !== null) {
      const elapsed = Math.floor((Date.now() - startTime) / 1000);
      setQuestionTimeTaken(prev => {
        const next = [...prev];
        next[questionIndex] = (prev[questionIndex] || 0) + elapsed;
        return next;
      });
      // Reset start time so we don't double count
      setQuestionStartTimes(prev => {
        const next = [...prev];
        next[questionIndex] = null;
        return next;
      });
    }
  };

  const checkAnswer = async (questionID, selectedID, options = {}) => {
    const { updateState = true, questionIndex } = options;
    try {
      const response = await axios.post(`${API_BASE_URL}/check-answer.php`, {
        questionID,
        selectedID
      });
      
      let data = response.data;
      
      // If data is a string, try to parse it as JSON
      if (typeof data === 'string') {
        try {
          data = JSON.parse(data);
        } catch (parseErr) {
          console.error('Failed to parse response as JSON:', data);
          return null;
        }
      }
      
      if (data?.error) {
        console.error('Check answer error:', data.error);
        return null;
      }
      const isCorrect = data?.isCorrect === 1 || data?.isCorrect === true;
      const explanation = data?.explanation || '';

      if (updateState && typeof questionIndex === 'number') {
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
    fetchExerciseDetails();
    setStartTime(Date.now());
  }, [id]);

  const fetchExerciseDetails = async () => {
    try {
      setLoading(true);

      // Call backend API directly - use correct path to xampp htdocs
      const token = localStorage.getItem('token');
      const response = await axios.get(`${API_BASE_URL}/exercises.php?id=${id}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {}
      });
      const data = response.data;
      
      // Debug logging
      console.log('✅ Exercise loaded:', data.title, `(${data.exerciseType})`);
      console.log('📚 Questions:', data.questions?.length || 0);
      console.log('🧪 Is Test:', data.isTest || false);
      console.log('🔄 Has Attempted:', data.hasAttempted || false);
      
      setExercise(data);
      const questions = Array.isArray(data.questions) ? data.questions : [];
      const length = questions.length;
      
      // Initialize answers based on exercise type
      const initialAnswers = questions.map(question => {
        if (data.exerciseType === 'Fill in the Blank' && question.options && question.options.length > 0) {
          // For fill-in-the-blank, create an object with one key per blank
          const blankAnswers = {};
          question.options.forEach(opt => {
            blankAnswers[opt.id] = '';
          });
          return blankAnswers;
        }
        return ''; // For multiple choice, use string
      });
      setAnswers(initialAnswers);
      
      setQuestionCorrectness(Array.from({ length }, () => null));
      setQuestionExplanations(Array.from({ length }, () => ''));
      setWrongAnswersList([]);
      setShowWrongAnswersModal(false);
      setResults(null);
      setSubmitted(false);
      
      // Initialize question start times - start timer for first question
      const startTimes = Array.from({ length }, () => null);
      startTimes[0] = Date.now(); // Start timer for first question
      setQuestionStartTimes(startTimes);
      
      setQuestionTimeTaken(Array.from({ length }, () => 0)); // Initialize all to 0 seconds
      setShowExplanation(false);
      showToast('Exercise loaded successfully!', 'success');
    } catch (err) {
      showToast('Failed to load exercise', 'error');
      console.error('Fetch error:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleAnswerChange = async (index, value, blankId = null) => {
    if (!exercise || !exercise.questions) {
      return;
    }

    const question = exercise.questions[index];
    if (!question || index < 0 || index >= answers.length) {
      return;
    }

    const questionId = question?.grammarquestionID || question?.questionID || question?.id;
    if (!questionId) {
      console.error('❌ No questionId found in question:', question);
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
      if (exercise.exerciseType === 'Fill in the Blank' && blankId) {
        // For fill-in-the-blank with multiple blanks, update specific blank
        next[index] = {
          ...(typeof prev[index] === 'object' ? prev[index] : {}),
          [blankId]: value
        };
      } else {
        // For multiple choice, use string value
        next[index] = value;
      }
      return next;
    });

    const hasOptions = Array.isArray(question?.options) && question.options.length > 0;
    const isTestMode = exercise.isTest === true;

    // For Multiple Choice - check answer instantly (unless test mode)
    if (!isTestMode && exercise.exerciseType === 'Multiple Choice' && hasOptions && value && questionId) {
      console.log('🔵 Multiple Choice - Checking answer instantly for question:', questionId, 'value:', value);
      const result = await checkAnswer(questionId, value, { updateState: true, questionIndex: index });
      console.log('🔍 Check result:', result);
      
      if (result) {
        if (result.isCorrect) {
          console.log('✅ Correct answer!');
          showToast('Great job! That answer is correct.', 'success');
          if (index === currentQuestionIndex) {
            setShowExplanation(false);
          }
        } else {
          console.log('❌ Incorrect answer');
          const explanationMessage = result.explanation || 'That answer is incorrect.';
          showToast('Incorrect answer. Check the explanation.', 'error');
          setQuestionExplanations(prev => {
            const next = [...prev];
            next[index] = explanationMessage;
            return next;
          });
          if (index === currentQuestionIndex) {
            setShowExplanation(true);
          }
        }
      } else {
        console.log('⚠️ No result from checkAnswer');
      }
    } else if (exercise.exerciseType === 'Fill in the Blank' && !isTestMode) {
      // For Fill in the Blank - reset state when typing
      if (index === currentQuestionIndex) {
        setShowExplanation(false);
      }
      // Reset correctness state when user changes answer
      setQuestionCorrectness(prev => {
        const next = [...prev];
        next[index] = null;
        return next;
      });
      setQuestionExplanations(prev => {
        const next = [...prev];
        next[index] = '';
        return next;
      });
    }
  };

  const handleNext = () => {
    if (currentQuestionIndex < exercise.questions.length - 1) {
      // Finalize time for current question before moving
      finalizeQuestionTime(currentQuestionIndex);
      const nextIndex = currentQuestionIndex + 1;
      setCurrentQuestionIndex(nextIndex);
      setShowExplanation(false);
      // Start timer for next question
      setQuestionStartTimes(prev => {
        const next = [...prev];
        if (next[nextIndex] === null) {
          next[nextIndex] = Date.now();
        }
        return next;
      });
    }
  };

  const handlePrevious = () => {
    if (currentQuestionIndex > 0) {
      // Finalize time for current question before moving
      finalizeQuestionTime(currentQuestionIndex);
      const prevIndex = currentQuestionIndex - 1;
      setCurrentQuestionIndex(prevIndex);
      setShowExplanation(false);
      // Start timer for previous question
      setQuestionStartTimes(prev => {
        const next = [...prev];
        if (next[prevIndex] === null) {
          next[prevIndex] = Date.now();
        }
        return next;
      });
    }
  };

  const handleRetryExercise = () => {
    // Reset all state for retry
    setCurrentQuestionIndex(0);
    setAnswers(Array(exercise.questions.length).fill(exercise.exerciseType === 'Fill in the Blank' ? {} : ''));
    setQuestionCorrectness(Array(exercise.questions.length).fill(null));
    setQuestionExplanations(Array(exercise.questions.length).fill(''));
    setSubmitted(false);
    setResults(null);
    setShowWrongAnswersModal(false);
    setWrongAnswersList([]);
    setShowExplanation(false);
    
    // Reset timers
    const freshStartTimes = Array(exercise.questions.length).fill(null);
    freshStartTimes[0] = Date.now();
    setQuestionStartTimes(freshStartTimes);
    setQuestionTimeTaken(Array(exercise.questions.length).fill(0));
    
    showToast('Exercise reset. Good luck with your retry!', 'success');
  };

  const handleJumpToQuestion = (index) => {
    // Finalize time for current question before jumping
    finalizeQuestionTime(currentQuestionIndex);
    setCurrentQuestionIndex(index);
    setShowExplanation(false);
    // Start timer for the jumped-to question
    setQuestionStartTimes(prev => {
      const next = [...prev];
      if (next[index] === null) {
        next[index] = Date.now();
      }
      return next;
    });
  };

  // Instant check for fill-in-the-blank (triggered by "Check Answer" button)
  const handleCheckFillBlank = async () => {
    const question = exercise.questions[currentQuestionIndex];
    const questionId = question?.grammarquestionID || question?.questionID || question?.id;
    const userAnswer = answers[currentQuestionIndex];

    if (!questionId || !userAnswer || (typeof userAnswer === 'object' && Object.keys(userAnswer).length === 0)) {
      showToast('Please fill in your answer first', 'error');
      return;
    }

    // Transform answers from {optionID: answer} to {optionLabel: answer}
    const transformedAnswers = {};
    question.options.forEach(opt => {
      if (userAnswer[opt.id] !== undefined) {
        transformedAnswers[opt.label] = userAnswer[opt.id].trim();
      }
    });
    const fillBlankAnswersJSON = JSON.stringify(transformedAnswers);

    const result = await checkAnswer(questionId, fillBlankAnswersJSON, { updateState: true, questionIndex: currentQuestionIndex });
    
    if (result) {
      if (result.isCorrect) {
        showToast('Great job! That answer is correct.', 'success');
        setShowExplanation(false);
      } else {
        const explanationMessage = result.explanation || 'That answer is incorrect.';
        showToast('Incorrect answer. Check the explanation.', 'error');
        setQuestionExplanations(prev => {
          const next = [...prev];
          next[currentQuestionIndex] = explanationMessage;
          return next;
        });
        setShowExplanation(true);
      }
    }
  };

  const handleCheckAnswers = async () => {
    if (!exercise || !exercise.questions) {
      return;
    }

    try {
      // Finalize time for current question before checking
      finalizeQuestionTime(currentQuestionIndex);
      
      setSubmitting(true);
      setWrongAnswersList([]);
      setShowWrongAnswersModal(false);
      
      // Submit the exercise first to get accurate results from backend
      const submissionResult = await performSubmission({ skipLoadingToggle: true, suppressToast: true });

      if (!submissionResult || !submissionResult.questionResults) {
        showToast('Could not get submission results. Please try again.', 'error');
        setSubmitting(false);
        return;
      }

      const totalQuestions = exercise.questions.length;
      const newCorrectness = [...questionCorrectness];
      const newExplanations = [...questionExplanations];

      if (newCorrectness.length < totalQuestions) {
        newCorrectness.push(...Array.from({ length: totalQuestions - newCorrectness.length }, () => null));
      }
      if (newExplanations.length < totalQuestions) {
        newExplanations.push(...Array.from({ length: totalQuestions - newExplanations.length }, () => ''));
      }

      const wrongAnswers = [];
      
      // Build correctness array from submission results
      exercise.questions.forEach((question, index) => {
        const questionId = question?.grammarquestionID || question?.questionID || question?.id;
        const userAnswer = answers[index];
        
        // Find this question's result in the submission response
        const questionResult = submissionResult.questionResults.find(r => r.questionID === questionId);
        const isCorrect = questionResult ? (questionResult.isCorrected === 1) : false;
        const explanation = question.explanation || '';
        
        newCorrectness[index] = isCorrect;
        newExplanations[index] = explanation;

        if (index === currentQuestionIndex) {
          setShowExplanation(!isCorrect);
        }

        if (!isCorrect) {
          let selectedText = '';
          let correctText = '';
          
          if (exercise.exerciseType === 'Fill in the Blank' && typeof userAnswer === 'object') {
            // For fill-in-the-blank, format answers by blank
            const selectedParts = [];
            const correctParts = [];
            question.options.forEach(opt => {
              const userBlankValue = (userAnswer[opt.id] || '').trim();
              const correctValue = (opt.text || '').trim();
              selectedParts.push(`${opt.label}: ${userBlankValue || '(no answer)'}`);
              correctParts.push(`${opt.label}: ${correctValue}`);
            });
            selectedText = selectedParts.join(' | ');
            correctText = correctParts.join(' | ');
          } else {
            const hasOptions = Array.isArray(question?.options) && question.options.length > 0;
            const selectedOption = hasOptions
              ? question.options.find(opt => opt.id === userAnswer)
              : null;
            selectedText = hasOptions
              ? (selectedOption ? `${selectedOption.label}. ${selectedOption.text}` : 'No option selected')
              : ((userAnswer || '').trim() || 'No answer provided');
            const correctOption = hasOptions
              ? question.options.find(opt => opt.label === question.correctAnswer || opt.id === question.correctAnswer)
              : null;
            correctText = hasOptions
              ? (correctOption ? `${correctOption.label}. ${correctOption.text}` : `Option ${question.correctAnswer || 'N/A'}`)
              : ((question.correctAnswer || '').trim() || 'Refer to the explanation.');
          }
  
          wrongAnswers.push({
            questionId,
            index,
            question: question.questionText,
            selected: selectedText,
            correct: correctText,
            explanation: explanation || 'Review the explanation for more details.'
          });
        }
      });
  
      setQuestionCorrectness(newCorrectness);
      setQuestionExplanations(newExplanations);
      setResults(submissionResult);

      if (!submissionResult.success) {
        showToast('We could not save your attempt. Please try again.', 'error');
      }
  
      if (wrongAnswers.length > 0) {
        setWrongAnswersList(wrongAnswers);
        setShowWrongAnswersModal(true);
        showToast(`Review ${wrongAnswers.length} incorrect answer(s).`, 'error');
      } else if (submissionSucceeded) {
        showToast('Amazing! All answers are correct.', 'success');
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

    if (!exercise) {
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
      // Finalize time for current question before submission
      finalizeQuestionTime(currentQuestionIndex);
      
      // Calculate total time as SUM of all individual question times
      // This ensures individual times always add up to total time
      const totalTimeTaken = questionTimeTaken.reduce((sum, time) => sum + (time || 0), 0);

      const answersData = {};
      exercise.questions.forEach((question, idx) => {
        const questionId = question?.grammarquestionID || question?.questionID || question?.id;
        if (!questionId) {
          return;
        }

        // Use the accumulated time from questionTimeTaken array
        const questionTime = questionTimeTaken[idx] || 0;

        const selectedValue = answers[idx];

        // For fill-in-the-blank with multiple blanks, convert object to string
        let selectedIDValue = '';
        if (typeof selectedValue === 'object' && selectedValue !== null) {
          // Transform fill-in-the-blank answers from {optionID: answer} to {optionLabel: answer}
          // Also trim each answer value to remove extra spaces
          const transformedAnswers = {};
          if (Array.isArray(question.options) && question.options.length > 0) {
            question.options.forEach(opt => {
              if (selectedValue[opt.id] !== undefined) {
                // TRIM the answer to remove leading/trailing spaces
                transformedAnswers[opt.label] = selectedValue[opt.id].trim();
              }
            });
          }
          selectedIDValue = JSON.stringify(transformedAnswers);
        } else {
          selectedIDValue = selectedValue !== undefined && selectedValue !== null ? selectedValue : '';
        }

        answersData[questionId] = {
          selectedID: selectedIDValue,
          timeTaken: questionTime
        };
      });

      const submissionPayload = {
        userID: userId,
        exerciseID: id,
        answers: answersData,
        timeTaken: totalTimeTaken
      };

      // Log time tracking for debugging
      console.log('⏱️ Time Tracking Summary:');
      let calculatedSum = 0;
      exercise.questions.forEach((question, idx) => {
        const time = questionTimeTaken[idx] || 0;
        calculatedSum += time;
        console.log(`  Q${idx + 1}: ${time} seconds`);
      });
      console.log(`  Total: ${totalTimeTaken} seconds (Sum: ${calculatedSum}s)`);
      console.log('  ✅ Times match:', totalTimeTaken === calculatedSum);
      console.log('Submitting exercise payload:', submissionPayload);

      const response = await axios.post(`${API_BASE_URL}/submit-exercise.php`, submissionPayload);

      console.log('Submission response:', response.data);

      if (response.data.success) {
        if (!suppressToast) {
          showToast(`Submitted! Score: ${response.data.score}/${response.data.totalQuestions * 10} (${response.data.percentage}%)`, 'success');
        }
        
        // Show CEFR evaluation result for test exercises
        if (response.data.cefrEvaluation) {
          const cefrData = response.data.cefrEvaluation;
          // Update localStorage with new level
          const updatedUser = { ...user, learning_level: cefrData.learningBand };
          localStorage.setItem('user', JSON.stringify(updatedUser));
          setUser(updatedUser); // Update state so UI refreshes immediately
          
          // Dispatch custom event to notify UserTopBar to update
          window.dispatchEvent(new CustomEvent('userLevelUpdated', { detail: updatedUser }));
          
          setTimeout(() => {
            showToast(`🎓 ${cefrData.message}`, 'success');
          }, 1000);
        }
        // Show level up notification if user leveled up (from regular exercises)
        else if (response.data.levelUp && response.data.levelUp.newLevel) {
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
        setResults(response.data);
        return response.data; // Return the full response data
      }

      if (!suppressToast) {
        showToast(response.data.error || 'Submission failed', 'error');
      }
      return null;
    } catch (err) {
      console.error('Submit exercise error:', err?.response?.data || err.message, err);
      if (!suppressToast) {
        showToast('Failed to submit exercise', 'error');
      }
      console.error('Submit error:', err);
      return null;
    } finally {
      if (!skipLoadingToggle) {
        setSubmitting(false);
      }
    }

    return false;
  };

  if (loading) {
    return (
      <div className="user-page-layout">
        <UserSidebar sidebarOpen={sidebarOpen} setSidebarOpen={setSidebarOpen} onLogout={onLogout} />
        <div className="user-page-content">
          <div className="loading-state">
            <div className="spinner"></div>
            <p>Loading exercise...</p>
          </div>
        </div>
      </div>
    );
  }

  if (!exercise || !exercise.questions || exercise.questions.length === 0) {
    return (
      <div className="user-page-layout">
        <UserSidebar sidebarOpen={sidebarOpen} setSidebarOpen={setSidebarOpen} onLogout={onLogout} />
        <div className="user-page-content">
          <div className="error-state">
            <BookOpen size={48} />
            <h2>No Questions Available</h2>
            <p>This exercise doesn't have any questions yet.</p>
            <button onClick={() => navigate('/learning-path')} className="btn-back-primary">
              ← Back to Learning Path
            </button>
          </div>
        </div>
      </div>
    );
  }

  const currentQuestion = exercise.questions[currentQuestionIndex];
  const totalQuestions = exercise.questions.length;
  const isTestMode = exercise.isTest === true;
  const answeredCount = answers.reduce((count, value) => {
    if (value === undefined || value === null) {
      return count;
    }
    if (typeof value === 'string') {
      return value.trim() !== '' ? count + 1 : count;
    }
    if (typeof value === 'object') {
      // For objects, check if at least one blank has a non-empty answer
      const hasAnyAnswer = Object.values(value).some(ans => ans && ans.toString().trim() !== '');
      return hasAnyAnswer ? count + 1 : count;
    }
    return count + 1;
  }, 0);
  const progress = totalQuestions > 0 ? (answeredCount / totalQuestions) * 100 : 0;
  const currentQuestionCorrect = questionCorrectness[currentQuestionIndex];
  const currentExplanation = questionExplanations[currentQuestionIndex] || currentQuestion.explanation;
  const autoShowExplanation = currentQuestionCorrect === false;
  const explanationVisible = autoShowExplanation || showExplanation;

  return (
    <div className="user-page-layout">
      <UserSidebar sidebarOpen={sidebarOpen} setSidebarOpen={setSidebarOpen} onLogout={onLogout} />
      <div className="user-page-content">
        {/* Top Bar */}
        <header className="user-topbar">
          <div className="topbar-title">
            <button
              className="back-btn-mini"
              style={{marginRight: 12, display: 'flex', alignItems: 'center', border: 'none', background: 'transparent', cursor: 'pointer', color: '#1e3c72'}}
              onClick={() => navigate('/learning-path')}
              title="Back to Learning Path"
            >
              <ArrowLeft size={22} />
            </button>
            <h1>{exercise?.title || 'Grammar Exercise'}</h1>
          </div>
          <div className="topbar-actions">
            <button className="topbar-icon-btn">
              <Bell size={20} />
            </button>
            <div className="user-profile-btn" onClick={() => navigate('/profile')}>
              <div className="profile-avatar">
                {user?.name?.charAt(0) || user?.username?.charAt(0) || 'U'}
              </div>
              <div className="profile-info">
                <span className="profile-name">{user?.name || user?.username || 'User'}</span>
                <span className="profile-level">Level {user?.learning_level || user?.userLevel || user?.level || 'Beginner'}</span>
              </div>
            </div>
          </div>
        </header>

        <div className="topic-wrapper">
          {/* Badges Section */}
          <div className="topic-badges">
            <span className="badge-item difficulty-badge" style={{backgroundColor: getDifficultyColor(exercise.difficultyLevel)}}>
              {exercise.difficultyLevel}
            </span>
            <span className="badge-item type-badge">{exercise.exerciseType}</span>
            <span className="badge-item points-badge">⭐ {exercise.totalScore} pts</span>
            {isTestMode && exercise.hasAttempted && (
              <span className="badge-item" style={{backgroundColor: '#f59e0b', color: '#fff', fontWeight: '600'}}>
                🔄 Retry Mode
              </span>
            )}
          </div>
          
          {/* Show CEFR Result after test completion */}
          {isTestMode && results && results.cefrEvaluation && (
            <div style={{
              marginTop: '16px',
              padding: '20px',
              background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
              borderRadius: '12px',
              color: '#fff',
              textAlign: 'center',
              boxShadow: '0 4px 12px rgba(0,0,0,0.15)'
            }}>
              <h3 style={{margin: '0 0 12px 0', fontSize: '24px', fontWeight: '700'}}>
                🎓 Your Learning Level
              </h3>
              <div style={{fontSize: '32px', fontWeight: '800', margin: '12px 0'}}>
                {results.cefrEvaluation.learningBand}
              </div>
              <p style={{margin: '8px 0 0 0', fontSize: '14px', opacity: 0.9}}>
                CEFR Level: {results.cefrEvaluation.cefrLevel}
              </p>
              <p style={{margin: '8px 0 0 0', fontSize: '14px', opacity: 0.9}}>
                {results.cefrEvaluation.message}
              </p>
            </div>
          )}

          {/* Main Grid Layout */}
          <div className="topic-grid">
            {/* Left - Questions Tracker */}
            <aside className="topic-sidebar">
              <div className="sidebar-card">
                <h3 className="sidebar-title">Questions Progress</h3>
                
                <div className="progress-stat">
                  <div className="stat-label">Overall Progress</div>
                  <div className="stat-value">{Math.round(progress)}%</div>
                </div>

                <div className="questions-tracker">
                  {exercise.questions.map((question, index) => {
                    const answerValue = answers[index];
                    let isAnswered = false;
                    if (answerValue !== undefined && answerValue !== null) {
                      if (typeof answerValue === 'string') {
                        isAnswered = answerValue.trim() !== '';
                      } else if (typeof answerValue === 'object') {
                        // For objects, check if at least one blank has a non-empty answer
                        isAnswered = Object.values(answerValue).some(ans => ans && ans.toString().trim() !== '');
                      } else {
                        isAnswered = true;
                      }
                    }
                    return (
                      <button
                        key={(question?.grammarquestionID || question?.questionID || question?.id || index)}
                        className={`tracker-dot ${index === currentQuestionIndex ? 'current' : ''} ${isAnswered ? 'completed' : ''}`}
                        onClick={() => handleJumpToQuestion(index)}
                        title={`Question ${index + 1}`}
                      >
                        {isAnswered ? <CheckCircle size={14} /> : index + 1}
                      </button>
                    );
                  })}
                </div>

                <div className="sidebar-stats">
                  <div className="stat-item">
                    <span className="stat-name">Answered</span>
                    <span className="stat-number">{answeredCount}/{exercise.questions.length}</span>
                  </div>
                  <div className="stat-item">
                    <span className="stat-name">Remaining</span>
                    <span className="stat-number">{exercise.questions.length - answeredCount}</span>
                  </div>
                </div>
              </div>
            </aside>

            {/* Right - Question Content */}
            <main className="topic-content">
              {/* Question Card */}
              <div className="question-card">
                <div className="card-header">
                  <div className="question-number">
                    <span className="number-badge">{currentQuestionIndex + 1}</span>
                    <div className="number-info">
                      <p className="number-label">Question {currentQuestionIndex + 1} of {exercise.questions.length}</p>
                      <p className="number-points">{currentQuestion.marks} {currentQuestion.marks === 1 ? 'point' : 'points'}</p>
                    </div>
                  </div>
                </div>

                <div className="card-body">
                  {/* Display reading passage BEFORE question if present (for test) */}
                  {currentQuestion.readingPassage && (
                    <div className="reading-passage" style={{
                      marginBottom: '24px',
                      padding: '20px',
                      backgroundColor: '#1e3c72',
                      borderLeft: '4px solid #f8f9fa',
                      borderRadius: '8px',
                      fontSize: '15px',
                      lineHeight: '1.8',
                      whiteSpace: 'pre-wrap'
                    }}>
                      <strong style={{display: 'block', marginBottom: '12px', color: '#f8f9fa', fontSize: '16px'}}>📖 Reading Passage</strong>
                      {currentQuestion.readingPassage}
                    </div>
                  )}
                  
                  {/* Display video iframe BEFORE question if present (for test) */}
                  {currentQuestion.videoUrl && (
                    <div className="video-container" style={{
                      marginBottom: '24px',
                      padding: '16px',
                      backgroundColor: '#f0f4ff',
                      borderRadius: '8px'
                    }}>
                      <strong style={{display: 'block', marginBottom: '12px', color: '#1e3c72', fontSize: '16px'}}>🎥 Watch this video before answering</strong>
                      <div style={{
                        position: 'relative',
                        paddingBottom: '56.25%', // 16:9 aspect ratio
                        height: 0,
                        overflow: 'hidden',
                        borderRadius: '8px',
                        backgroundColor: '#000'
                      }}>
                        <iframe
                          src={currentQuestion.videoUrl.replace('watch?v=', 'embed/')}
                          style={{
                            position: 'absolute',
                            top: 0,
                            left: 0,
                            width: '100%',
                            height: '100%',
                            border: 'none'
                          }}
                          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                          allowFullScreen
                          title="Question Video"
                        />
                      </div>
                    </div>
                  )}
                  
                  <div className="question-section">
                    <h2 className="question-title">{currentQuestion.questionText}</h2>
                  </div>

                  {/* Answer Options */}
                  <div className="answers-section">
                    <p className="section-label">Your Answer:</p>
                    
                    {exercise.exerciseType === 'Multiple Choice' ? (
                      <div className="options-container">
                        {currentQuestion.options && currentQuestion.options.map((option, idx) => {
                          const selectedAnswer = answers[currentQuestionIndex];
                          const isSelected = String(selectedAnswer) === String(option.id);
                          const isCorrectSelection = typeof currentQuestionCorrect === 'boolean' && isSelected && currentQuestionCorrect;
                          const isIncorrectSelection = typeof currentQuestionCorrect === 'boolean' && isSelected && !currentQuestionCorrect;
                          const shouldHighlightCorrectOption = currentQuestionCorrect === false && currentQuestion.correctAnswer && option.label === currentQuestion.correctAnswer;
                          const optionClassName = [
                            'option',
                            isSelected ? 'selected' : '',
                            isCorrectSelection ? 'correct' : '',
                            isIncorrectSelection ? 'incorrect' : '',
                            shouldHighlightCorrectOption ? 'correct-answer' : ''
                          ].filter(Boolean).join(' ');

                          return (
                            <label 
                              key={idx} 
                              className={optionClassName}
                            >
                              <input
                                type="radio"
                                name={`q-${currentQuestionIndex}`}
                                value={option.id}
                                checked={isSelected}
                                onChange={(e) => handleAnswerChange(currentQuestionIndex, e.target.value)}
                              />
                              <div className="option-content">
                                <span className="option-letter">{option.label}</span>
                                <span className="option-text">{option.text}</span>
                              </div>
                            </label>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="fill-blank">
                        {currentQuestion.options && currentQuestion.options.length > 0 ? (
                          currentQuestion.options.map((option, optIdx) => {
                            const isMultipleBlanks = currentQuestion.options.length > 1;
                            const currentAnswer = typeof answers[currentQuestionIndex] === 'object' 
                              ? (answers[currentQuestionIndex]?.[option.id] ?? '')
                              : '';
                            return (
                              <div key={optIdx} className="fill-blank-item">
                                {isMultipleBlanks && (
                                  <label className="blank-label">Blank {option.label}:</label>
                                )}
                                <input
                                  type="text"
                                  className="fill-input"
                                  value={currentAnswer}
                                  onChange={(e) => handleAnswerChange(currentQuestionIndex, e.target.value, option.id)}
                                  placeholder={isMultipleBlanks ? `Answer for blank ${option.label}...` : "Type your answer here..."}
                                />
                              </div>
                            );
                          })
                        ) : (
                          <input
                            type="text"
                            className="fill-input"
                            value={(answers[currentQuestionIndex] ?? '')}
                            onChange={(e) => handleAnswerChange(currentQuestionIndex, e.target.value)}
                            placeholder="Type your answer here..."
                          />
                        )}
                      </div>
                    )}

                    {typeof currentQuestionCorrect === 'boolean' && (
                      <div className={`answer-feedback ${currentQuestionCorrect ? 'correct' : 'incorrect'}`}>
                        {currentQuestionCorrect ? 'Correct! Keep it up.' : 'Incorrect. Review the explanation below.'}
                        {!currentQuestionCorrect && exercise.exerciseType === 'Fill in the Blank' && currentQuestion.options && currentQuestion.options.length > 0 && (
                          <div className="feedback-correct-answer">
                            <strong>Correct Answer:</strong> {currentQuestion.options.map(opt => `${opt.label}. ${opt.text}`).join(', ')}
                          </div>
                        )}
                        {!currentQuestionCorrect && (
                          <div className="feedback-explanation">
                            {currentExplanation || 'Check the explanation for more details.'}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Explanation - Hidden in test mode */}
                  {!isTestMode && currentQuestion.explanation && (
                    <div className="explanation-section">
                      <button 
                        className={`exp-toggle ${explanationVisible ? 'show' : ''}`}
                        onClick={() => {
                          if (!autoShowExplanation) {
                            setShowExplanation(prev => !prev);
                          }
                        }}
                        disabled={autoShowExplanation}
                      >
                        <Lightbulb size={16} />
                        {autoShowExplanation ? 'Explanation' : (explanationVisible ? 'Hide Explanation' : 'View Explanation')}
                      </button>
                      {explanationVisible && (
                        <div className="explanation-box">
                          <p>{currentExplanation}</p>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Navigation Card */}
              <div className="navigation-card">
                <button
                  onClick={handlePrevious}
                  disabled={currentQuestionIndex === 0}
                  className="nav-action-btn prev-btn"
                >
                  <ChevronLeft size={18} />
                  Previous
                </button>

                <div className="nav-indicator">
                  {currentQuestionIndex + 1} / {exercise.questions.length}
                </div>

                {currentQuestionIndex === exercise.questions.length - 1 ? (
                  <button 
                    onClick={handleCheckAnswers}
                    disabled={submitting}
                    className="nav-action-btn submit-btn"
                  >
                    <CheckCircle size={18} />
                    {submitting ? 'Processing...' : 'Check Answers'}
                  </button>
                ) : (
                  <button
                    onClick={handleNext}
                    className="nav-action-btn next-btn"
                  >
                    Next
                    <ChevronRight size={18} />
                  </button>
                )}
              </div>
            </main>
          </div>
        </div>
      </div>

      {/* Toast */}
      {toast.show && (
        <div className={`toast-notification toast-${toast.type}`}>
          {toast.message}
        </div>
      )}

      {/* Wrong Answers Modal */}
      {showWrongAnswersModal && (
        <div className="wrong-answers-modal-overlay">
          <div className="wrong-answers-modal">
            <h3>Review Incorrect Answers</h3>
            <p>You have {wrongAnswersList.length} incorrect answer(s). Review them below:</p>
            <p>Your attempt has been saved automatically. Update your answers and re-check when you're ready.</p>
            <ul>
              {wrongAnswersList.map((item, idx) => (
                <li key={idx}>
                  <strong>Question {item.index + 1}:</strong> {item.question}
                  <br />
                  <span><em>Your Answer:</em> {item.selected}</span>
                  <br />
                  <span><em>Correct Answer:</em> {item.correct}</span>
                  <br />
                  <em>Explanation:</em> {item.explanation}
                </li>
              ))}
            </ul>
            <div className="wrong-answers-actions">
              <button onClick={() => setShowWrongAnswersModal(false)} className="btn-secondary">Close &amp; Fix</button>
              <button onClick={handleRetryExercise} className="btn-primary">
                Retry Exercise
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Success Modal - Show when all answers correct */}
      {submitted && results && wrongAnswersList.length === 0 && !showWrongAnswersModal && (
        <div className="wrong-answers-modal-overlay">
          <div className="wrong-answers-modal" style={{textAlign: 'center'}}>
            <div style={{fontSize: '48px', marginBottom: '16px'}}>🎉</div>
            <h3>Perfect! All Correct!</h3>
            <p style={{fontSize: '16px', marginBottom: '24px'}}>
              Congratulations! You got {results.correctCount}/{results.totalQuestions} questions correct.
            </p>
            <p style={{fontSize: '14px', marginBottom: '16px', color: '#666'}}>
              Score: {results.score} points ({results.percentage}%)
            </p>
            <div className="wrong-answers-actions">
              <button onClick={() => navigate('/learning-path')} className="btn-secondary">Back to Learning Path</button>
              <button onClick={handleRetryExercise} className="btn-primary">
                Retry Exercise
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

export default TopicDetails;


