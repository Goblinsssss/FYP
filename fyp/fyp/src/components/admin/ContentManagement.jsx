import React, { useState, useEffect, useCallback } from 'react';
import { Search, Plus, Eye, Edit2, Archive, ArchiveRestore, X, FilterX } from 'lucide-react';
import Pagination from '../shared/Pagination';
import axios from 'axios';
import API_BASE_URL from '../../utils/apiConfig';
import '../../styles/ContentManagement.css';

const ContentManagement = ({ onSessionExpired }) => {
  const [contents, setContents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filteredContents, setFilteredContents] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterType, setFilterType] = useState('all');
  const [filterLevel, setFilterLevel] = useState('all');
  const [filterStatus, setFilterStatus] = useState('all');
  const [sortConfig, setSortConfig] = useState({ key: 'exerciseID', direction: 'asc' });
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);

  // Toast notification state
  const [toast, setToast] = useState({ show: false, message: '', type: '' });

  // Modal states
  const [showViewModal, setShowViewModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showAddModal, setShowAddModal] = useState(false);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [selectedContent, setSelectedContent] = useState(null);
  const [confirmAction, setConfirmAction] = useState(null);

  // Categories state
  const [categories, setCategories] = useState([]);

  // Toast notification function
  const showToast = (message, type = 'success') => {
    setToast({ show: true, message, type });
    setTimeout(() => {
      setToast({ show: false, message: '', type: '' });
    }, 3000);
  };

  // Form states for Add/Edit
  const [formData, setFormData] = useState({
    title: '',
    difficultyLevel: 'Beginner',
    exerciseType: 'Multiple Choice',
    categoryID: '',
    totalScore: 0
  });

  // Questions array
  const [questions, setQuestions] = useState([
    {
      questionText: '',
      explanation: '',
      marks: 1,
      options: [
        { label: 'A', text: '' },
        { label: 'B', text: '' }
      ],
      correctAnswer: 'A'
    }
  ]);

  // Validation errors state
  const [errors, setErrors] = useState({});

  // Handle session expired - redirect to login
  const handleSessionExpired = useCallback(() => {
    // Clear localStorage
    localStorage.removeItem('user');
    localStorage.removeItem('token');
    
    // Show toast notification
    showToast('Your session has expired. Please log in again.', 'error');
    
    // Call parent's logout handler
    if (onSessionExpired) {
      onSessionExpired();
    }
  }, [onSessionExpired]);

  // Validation Functions - Collect ALL errors instead of stopping at first error
  const validateAll = (currentExerciseID = null) => {
    const newErrors = {};
    let isValid = true;

    // Validate title
    if (!formData.title.trim()) {
      newErrors.title = 'Exercise title is required';
      isValid = false;
    } else if (formData.title.trim().length < 3) {
      newErrors.title = 'Exercise title must be at least 3 characters';
      isValid = false;
    } else if (formData.title.trim().length > 200) {
      newErrors.title = 'Exercise title must not exceed 200 characters';
      isValid = false;
    } else {
      // Check for duplicate title
      const duplicate = contents.find(c => 
        c.title.toLowerCase().trim() === formData.title.toLowerCase().trim() && 
        c.exerciseID !== currentExerciseID
      );
      
      if (duplicate) {
        newErrors.title = 'This exercise title already exists';
        isValid = false;
      }
    }

    // Validate category
    if (!formData.categoryID) {
      newErrors.categoryID = 'Please select a category';
      isValid = false;
    }

    // Validate questions
    if (questions.length === 0) {
      newErrors.questions = 'Please add at least one question';
      isValid = false;
    } else {
      questions.forEach((q, i) => {
        // Validate question text
        if (!q.questionText.trim()) {
          newErrors[`question_${i}_text`] = 'Question text is required';
          isValid = false;
        } else if (q.questionText.trim().length < 5) {
          newErrors[`question_${i}_text`] = 'Question text must be at least 5 characters';
          isValid = false;
        }

        // Validate marks
        const marks = parseInt(q.marks);
        if (isNaN(marks) || marks < 1 || marks > 100) {
          newErrors[`question_${i}_marks`] = 'Marks must be between 1 and 100';
          isValid = false;
        }

        // Validate options based on exercise type
        if (formData.exerciseType === 'Multiple Choice') {
          if (!q.options || q.options.length < 2) {
            newErrors[`question_${i}_options`] = 'Must have at least 2 options';
            isValid = false;
          } else {
            // Check if all options have text
            q.options.forEach((opt, optIndex) => {
              if (!opt.text.trim()) {
                newErrors[`question_${i}_option_${optIndex}`] = 'Option text is required';
                isValid = false;
              }
            });

            // Check for duplicate options
            const optionTexts = q.options.map(opt => opt.text.toLowerCase().trim());
            const uniqueOptions = new Set(optionTexts);
            if (uniqueOptions.size !== optionTexts.length) {
              newErrors[`question_${i}_options_duplicate`] = 'Duplicate options are not allowed';
              isValid = false;
            }

            // Validate correct answer
            if (!q.correctAnswer || q.correctAnswer.trim() === '') {
              newErrors[`question_${i}_correct`] = 'Please select a correct answer';
              isValid = false;
            } else {
              // Validate that correct answer exists in options
              const correctOptionExists = q.options.some(opt => opt.label === q.correctAnswer);
              if (!correctOptionExists) {
                newErrors[`question_${i}_correct`] = 'Correct answer must match one of the option labels';
                isValid = false;
              }
            }
          }
        } else if (formData.exerciseType === 'Fill in the Blank') {
          if (!q.options || q.options.length < 1) {
            newErrors[`question_${i}_options`] = 'Must have at least 1 blank/answer';
            isValid = false;
          } else {
            // Check if all blanks have text
            q.options.forEach((opt, optIndex) => {
              if (!opt.text.trim()) {
                newErrors[`question_${i}_option_${optIndex}`] = 'Blank answer is required';
                isValid = false;
              }
            });
          }
        }
      });
    }

    setErrors(newErrors);
    return isValid;
  };

  // Check if user session is valid
  const checkSession = useCallback(() => {
    const userStr = localStorage.getItem('user');
    const token = localStorage.getItem('token');
    
    console.log('=== Session Check ===');
    console.log('User string from localStorage:', userStr);
    console.log('Token from localStorage:', token ? 'exists' : 'missing');
    
    if (!userStr || !token) {
      console.error('Session check failed: Missing user or token');
      handleSessionExpired();
      return false;
    }
    
    const user = JSON.parse(userStr);
    console.log('Parsed user object:', user);
    console.log('User role:', user.role);
    
    // Check if user exists and has admin role (either admin or super_admin)
    if (!user.role || (user.role !== 'admin' && user.role !== 'super_admin')) {
      console.error('Session check failed: User role is not admin. Current role:', user.role);
      handleSessionExpired();
      return false;
    }
    
    console.log('✓ Session valid - Admin authenticated');
    return true;
  }, [handleSessionExpired]);

  // Get logged-in admin ID from localStorage
  const getAdminID = useCallback(() => {
    const userStr = localStorage.getItem('user');
    const token = localStorage.getItem('token');
    
    console.log('=== Getting Admin ID ===');
    
    if (!userStr || !token) {
      console.error('getAdminID failed: Missing user or token');
      handleSessionExpired();
      return null;
    }
    
    const user = JSON.parse(userStr);
    console.log('User object:', user);
    
    // Check if user exists and has admin role (either admin or super_admin)
    if (!user.role || (user.role !== 'admin' && user.role !== 'super_admin')) {
      console.error('getAdminID failed: User role is not admin. Current role:', user.role);
      handleSessionExpired();
      return null;
    }
    
    const adminID = user.id || user.adminID || null;
    console.log('Admin ID:', adminID);
    
    if (!adminID) {
      console.error('getAdminID failed: Admin ID not found in user object');
      handleSessionExpired();
      return null;
    }
    
    return adminID;
  }, [handleSessionExpired]);

  // Check session on component mount
  useEffect(() => {
    // Check session first
    const isValid = checkSession();
    if (!isValid) {
      return;
    }
    
    // Setup axios interceptor for handling authentication errors
    const interceptor = axios.interceptors.response.use(
      (response) => response,
      (error) => {
        // Handle 401 Unauthorized or 403 Forbidden
        if (error.response && (error.response.status === 401 || error.response.status === 403)) {
          console.error('Authentication error:', error.response.status);
          handleSessionExpired();
        }
        return Promise.reject(error);
      }
    );

    // Fetch data after session validation
    fetchContents();
    fetchCategories();

    // Cleanup interceptor on unmount
    return () => {
      axios.interceptors.response.eject(interceptor);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const fetchCategories = async () => {
    try {
      const response = await axios.get(`${API_BASE_URL}/categories.php`);
      setCategories(Array.isArray(response.data) ? response.data : []);
    } catch (error) {
      console.error('Error fetching categories:', error);
      showToast('Failed to load categories', 'error');
      setCategories([]); // Set empty array on error
    }
  };

  const fetchContents = async () => {
    try {
      setLoading(true);
      console.log('Fetching exercises from API...');
      const response = await axios.get(`${API_BASE_URL}/exercises.php`);
      console.log('Fetched exercises:', response.data?.length || 0, 'items');
      console.log('First exercise isArchive:', response.data?.[0]?.isArchive);
      setContents(Array.isArray(response.data) ? response.data : []);
      setLoading(false);
    } catch (error) {
      console.error('Error fetching exercises:', error);
      showToast('Failed to load exercises', 'error');
      setContents([]); // Set empty array on error to prevent crashes
      setLoading(false);
    }
  };

  // Clear all filters
  const handleClearFilters = () => {
    setSearchTerm('');
    setFilterType('all');
    setFilterLevel('all');
    setFilterStatus('all');
  };

  // Search and filter
  useEffect(() => {
    let filtered = contents.filter(content => {
      const matchesSearch = 
        content.title.toLowerCase().includes(searchTerm.toLowerCase());
      
      const matchesType = 
        filterType === 'all' || content.categoryID === filterType;
      
      const matchesLevel = 
        filterLevel === 'all' || content.difficultyLevel === filterLevel;
      
      const matchesStatus = 
        filterStatus === 'all' || 
        (filterStatus === 'active' && content.isArchive === 0) ||
        (filterStatus === 'archived' && content.isArchive === 1);
      
      return matchesSearch && matchesType && matchesLevel && matchesStatus;
    });
    
    // Apply sorting
    filtered = sortData(filtered, sortConfig.key, sortConfig.direction);
    setFilteredContents(filtered);
    setCurrentPage(1);
  }, [searchTerm, filterType, filterLevel, filterStatus, contents, sortConfig]);

  // Sorting function
  const sortData = (data, key, direction) => {
    return [...data].sort((a, b) => {
      let aValue = a[key];
      let bValue = b[key];

      if (aValue === null || aValue === undefined) return 1;
      if (bValue === null || bValue === undefined) return -1;

      if (typeof aValue === 'string') aValue = aValue.toLowerCase();
      if (typeof bValue === 'string') bValue = bValue.toLowerCase();

      if (aValue < bValue) {
        return direction === 'asc' ? -1 : 1;
      }
      if (aValue > bValue) {
        return direction === 'asc' ? 1 : -1;
      }
      return 0;
    });
  };

  // Handle column sort
  const handleSort = (key) => {
    let direction = 'asc';
    if (sortConfig.key === key && sortConfig.direction === 'asc') {
      direction = 'desc';
    }
    setSortConfig({ key, direction });
  };

  // Fetch exercise with questions and options
  const fetchExerciseDetails = async (exerciseID) => {
    try {
      // For now, we'll fetch from the single endpoint
      // Later you can create a dedicated endpoint for full exercise details
      const response = await axios.get(`${API_BASE_URL}/exercises.php/${exerciseID}`);
      return response.data;
    } catch (error) {
      console.error('Error fetching exercise details:', error);
      return null;
    }
  };

  // View content details
  const handleView = async (content) => {
    setSelectedContent(content);
    setShowViewModal(true);
    
    // Fetch full details with questions
    const fullDetails = await fetchExerciseDetails(content.exerciseID);
    if (fullDetails) {
      setSelectedContent(fullDetails);
    }
  };

  // Open edit modal
  const handleEdit = async (content) => {
    setSelectedContent(content);
    setFormData({
      title: content.title,
      difficultyLevel: content.difficultyLevel,
      exerciseType: content.exerciseType || 'Multiple Choice',
      totalScore: content.totalScore || 0,
      categoryID: content.categoryID || '',
      adminID: content.adminID || ''
    });
    
    // Fetch full details with questions
    const fullDetails = await fetchExerciseDetails(content.exerciseID);
    if (fullDetails && fullDetails.questions) {
      console.log('=== LOADED EXERCISE DETAILS ===');
      console.log('Full details:', fullDetails);
      
      // Convert questions to the format used in the form
      const formattedQuestions = fullDetails.questions.map(q => {
        // Check if options exist and is an array
        let formattedOptions = [];
        
        if (Array.isArray(q.options) && q.options.length > 0) {
          // Options are already in correct format from backend
          formattedOptions = q.options.map(opt => ({
            label: opt.label,
            text: opt.text,
            isCorrect: opt.label === q.correctAnswer
          }));
        } else {
          // Default options if none exist
          formattedOptions = [
            { label: 'A', text: '', isCorrect: false },
            { label: 'B', text: '', isCorrect: false }
          ];
        }
        
        return {
          questionText: q.questionText || '',
          explanation: q.explanation || '',
          marks: q.marks || 1,
          options: formattedOptions,
          correctAnswer: q.correctAnswer || 'A'
        };
      });
      
      console.log('=== FORMATTED QUESTIONS ===');
      console.log('Formatted questions:', formattedQuestions);
      
      setQuestions(formattedQuestions);
    } else {
      // Default if no questions found
      setQuestions([
        {
          questionText: '',
          explanation: '',
          marks: 1,
          options: [
            { label: 'A', text: '' },
            { label: 'B', text: '' }
          ],
          correctAnswer: 'A'
        }
      ]);
    }
    
    setErrors({});
    setShowEditModal(true);
  };

  // Open add modal
  const handleAdd = () => {
    setFormData({
      title: '',
      difficultyLevel: 'Beginner',
      exerciseType: 'Multiple Choice',
      categoryID: '',
      totalScore: 0
    });
    setQuestions([
      {
        questionText: '',
        explanation: '',
        marks: 1,
        options: [
          { label: 'A', text: '', isCorrect: false },
          { label: 'B', text: '', isCorrect: false }
        ],
        correctAnswer: 'A'
      }
    ]);
    setErrors({});
    setShowAddModal(true);
  };

  // Close add modal
  const handleCloseAddModal = () => {
    setErrors({});
    setShowAddModal(false);
  };

  // Close edit modal
  const handleCloseEditModal = () => {
    setErrors({});
    setShowEditModal(false);
  };

  // Add new question
  const addQuestion = () => {
    const newQuestion = formData.exerciseType === 'Fill in the Blank'
      ? {
          questionText: '',
          explanation: '',
          marks: 1,
          options: [
            { label: '1', text: '', isCorrect: true }
          ],
          correctAnswer: ''
        }
      : {
          questionText: '',
          explanation: '',
          marks: 1,
          options: [
            { label: 'A', text: '', isCorrect: false },
            { label: 'B', text: '', isCorrect: false }
          ],
          correctAnswer: 'A'
        };
    
    setQuestions([...questions, newQuestion]);
  };

  // Remove question
  const removeQuestion = (index) => {
    if (questions.length > 1) {
      const newQuestions = questions.filter((_, i) => i !== index);
      setQuestions(newQuestions);
    }
  };

  // Handle question input change
  const handleQuestionChange = (index, field, value) => {
    const newQuestions = [...questions];
    
    // Strict validation for marks field - only positive integers
    if (field === 'marks') {
      // Remove any non-digit characters
      const cleanValue = value.replace(/[^\d]/g, '');
      // Only update if it's a valid positive integer or empty
      newQuestions[index][field] = cleanValue;
    } else {
      newQuestions[index][field] = value;
    }
    
    setQuestions(newQuestions);
    
    // Clear related errors when user types
    const errorKey = `question_${index}_${field === 'questionText' ? 'text' : field === 'marks' ? 'marks' : field}`;
    if (errors[errorKey]) {
      setErrors(prev => ({ ...prev, [errorKey]: '' }));
    }
  };

  // Handle option change
  const handleOptionChange = (qIndex, optionIndex, value) => {
    const newQuestions = [...questions];
    newQuestions[qIndex].options[optionIndex].text = value;
    setQuestions(newQuestions);
    
    // Clear option error when user types
    const errorKey = `question_${qIndex}_option_${optionIndex}`;
    if (errors[errorKey]) {
      setErrors(prev => ({ ...prev, [errorKey]: '' }));
    }
  };

  // Add option to a question
  const addOption = (qIndex) => {
    const newQuestions = [...questions];
    const currentOptions = newQuestions[qIndex].options;
    
    if (formData.exerciseType === 'Fill in the Blank') {
      // For Fill in the Blank: use numbers 1, 2, 3...
      const nextLabel = (currentOptions.length + 1).toString();
      currentOptions.push({ label: nextLabel, text: '', isCorrect: true });
      setQuestions(newQuestions);
    } else {
      // For Multiple Choice: use letters A, B, C, D...
      const nextLabelCode = 65 + currentOptions.length; // 65 is 'A' in ASCII
      if (nextLabelCode <= 90) { // Up to 'Z'
        const nextLabel = String.fromCharCode(nextLabelCode);
        currentOptions.push({ label: nextLabel, text: '', isCorrect: false });
        setQuestions(newQuestions);
      } else {
        showToast('Maximum 26 options allowed (A-Z)', 'error');
      }
    }
  };

  // Remove option from a question
  const removeOption = (qIndex, optionIndex) => {
    const newQuestions = [...questions];
    const minOptions = formData.exerciseType === 'Fill in the Blank' ? 1 : 2;
    
    if (newQuestions[qIndex].options.length > minOptions) {
      newQuestions[qIndex].options.splice(optionIndex, 1);
      
      // Re-label options after removal
      if (formData.exerciseType === 'Fill in the Blank') {
        // For Fill in the Blank: use numbers 1, 2, 3...
        newQuestions[qIndex].options = newQuestions[qIndex].options.map((opt, idx) => ({
          ...opt,
          label: (idx + 1).toString()
        }));
      } else {
        // For Multiple Choice: use letters A, B, C...
        newQuestions[qIndex].options = newQuestions[qIndex].options.map((opt, idx) => ({
          ...opt,
          label: String.fromCharCode(65 + idx)
        }));
        // Reset correct answer if it was the removed option
        const removedLabel = String.fromCharCode(65 + optionIndex);
        if (newQuestions[qIndex].correctAnswer === removedLabel) {
          newQuestions[qIndex].correctAnswer = 'A';
        }
      }
      
      setQuestions(newQuestions);
    } else {
      const message = formData.exerciseType === 'Fill in the Blank' 
        ? 'At least 1 blank is required'
        : 'At least 2 options are required';
      showToast(message, 'error');
    }
  };

  // Handle form input change
  const handleInputChange = (e) => {
    const { name, value } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: value
    }));
    
    // Clear error when user types
    if (errors[name]) {
      setErrors(prev => ({ ...prev, [name]: '' }));
    }
    
    // When exercise type changes, reset questions to default
    if (name === 'exerciseType') {
      if (value === 'Fill in the Blank') {
        // Reset to Fill in the Blank format - 1 blank
        setQuestions([{
          questionText: '',
          explanation: '',
          marks: 1,
          options: [
            { label: '1', text: '', isCorrect: true }
          ],
          correctAnswer: ''
        }]);
      } else {
        // Reset to Multiple Choice format - 2 options
        setQuestions([{
          questionText: '',
          explanation: '',
          marks: 1,
          options: [
            { label: 'A', text: '', isCorrect: false },
            { label: 'B', text: '', isCorrect: false }
          ],
          correctAnswer: 'A'
        }]);
      }
      // Clear all errors when switching type
      setErrors({});
    }
  };

  // Save new exercise
  const handleSaveNew = async () => {
    // Validate all fields and collect ALL errors
    if (!validateAll()) {
      showToast('Please fix all validation errors before submitting', 'error');
      return;
    }

    const adminID = getAdminID();
    if (!adminID) {
      return; // getAdminID already handles session expiry
    }

    // Calculate total score (only positive marks)
    const totalScore = questions.reduce((sum, q) => {
      const marks = parseInt(q.marks || 0);
      return sum + (marks > 0 ? marks : 0);
    }, 0);

    // Convert options format based on exercise type
    const questionsForBackend = questions.map(q => {
      if (formData.exerciseType === 'Fill in the Blank') {
        // Keep as array for Fill in the Blank - all answers are correct
        return {
          ...q,
          options: q.options.map(opt => ({
            label: opt.label,
            text: opt.text,
            isCorrect: true
          }))
        };
      } else {
        // Convert to object for Multiple Choice
        return {
          ...q,
          options: q.options.reduce((obj, opt) => {
            obj[opt.label] = opt.text;
            return obj;
          }, {})
        };
      }
    });

    try {
      await axios.post(`${API_BASE_URL}/exercises.php`, {
        ...formData,
        totalScore: totalScore,
        adminID: adminID,
        questions: questionsForBackend
      });
      
      console.log('=== CREATE SUCCESS ===');
      console.log('Response:', response.data);
      
      await fetchContents();
      
      // Try to get the exercise ID from response, otherwise just show success
      const exerciseID = response.data?.exerciseID || 'New exercise';
      showToast(`${exerciseID} created successfully with ${questions.length} question(s)!`, 'success');
      handleCloseAddModal();
    } catch (error) {
      console.error('=== CREATE ERROR ===');
      console.error('Error creating exercise:', error);
      console.error('Error response:', error.response);
      
      // Check for foreign key constraint error
      const errorMessage = error.response?.data?.error || error.message || 'Unknown error occurred';
      if (errorMessage.includes('foreign key constraint') || errorMessage.includes('adminID')) {
        handleSessionExpired();
      } else {
        showToast(`Failed to create exercise: ${errorMessage}`, 'error');
      }
    }
  };

  // Save edited exercise
  const handleSaveEdit = async () => {
    console.log('=== handleSaveEdit CALLED ===');
    console.log('formData:', formData);
    console.log('questions:', questions);
    
    // Validate all fields and collect ALL errors (excluding current exercise from duplicate check)
    if (!validateAll(selectedContent.exerciseID)) {
      showToast('Please fix all validation errors before submitting', 'error');
      return;
    }

    // Note: We don't validate questions for edit since backend doesn't support question updates yet
    console.log('=== VALIDATION PASSED ===');
    
    // Calculate total score (only positive marks)
    const totalScore = questions.reduce((sum, q) => {
      const marks = parseInt(q.marks || 0);
      return sum + (marks > 0 ? marks : 0);
    }, 0);

    console.log('Total Score:', totalScore);

    const adminID = getAdminID();
    console.log('Admin ID:', adminID);
    
    if (!adminID) {
      return; // Stop if no admin ID
    }

    try {
      console.log('=== SENDING UPDATE REQUEST ===');
      console.log('Exercise ID:', selectedContent.exerciseID);
      console.log('Request data:', {
        ...formData,
        totalScore: totalScore,
        adminID: adminID,
        isArchive: selectedContent.isArchive
      });
      
      // Note: Full edit with questions update would require backend support
      // For now, we only update basic exercise info
      await axios.put(`${API_BASE_URL}/exercises.php/${selectedContent.exerciseID}`, {
        ...formData,
        totalScore: totalScore,
        adminID: adminID,
        isArchive: selectedContent.isArchive
      });
      
      console.log('=== UPDATE SUCCESS ===');
      
      await fetchContents();
      showToast(`Exercise "${selectedContent.exerciseID}" updated successfully!`, 'success');
      handleCloseEditModal();
    } catch (error) {
      console.error('=== UPDATE ERROR ===');
      console.error('Error updating exercise:', error);
      console.error('Error response:', error.response);
      
      // Check for foreign key constraint error
      const errorMessage = error.response?.data?.error || error.message || 'Unknown error occurred';
      if (errorMessage.includes('foreign key constraint') || errorMessage.includes('adminID')) {
        handleSessionExpired();
      } else {
        showToast(`Failed to update exercise "${selectedContent.exerciseID}": ${errorMessage}`, 'error');
      }
    }
  };

  // Open confirm modal
  const openConfirmModal = (action, content) => {
    setConfirmAction(action);
    setSelectedContent(content);
    setShowConfirmModal(true);
  };

  // Handle confirm action
  const handleConfirm = () => {
    console.log('=== handleConfirm ===');
    console.log('confirmAction:', confirmAction);
    console.log('selectedContent:', selectedContent);
    
    if (confirmAction.type === 'archive') {
      console.log('Executing ARCHIVE action');
      handleArchive(selectedContent, 'Archived');
    } else if (confirmAction.type === 'unarchive') {
      console.log('Executing UNARCHIVE action');
      handleArchive(selectedContent, 'Active');
    }
  };

  // Archive/Unarchive content
  const handleArchive = async (content, newStatus) => {
    const adminID = getAdminID();
    if (!adminID) {
      return; // Stop if no admin ID
    }

    try {
      console.log('=== Archive/Unarchive Request ===');
      console.log('New Status:', newStatus);
      console.log('Content current isArchive:', content.isArchive);
      
      const isArchived = newStatus === 'Archived' ? 1 : 0;
      console.log('Calculated isArchive value:', isArchived);
      
      const updateData = {
        title: content.title,
        difficultyLevel: content.difficultyLevel,
        exerciseType: content.exerciseType,
        categoryID: content.categoryID,
        totalScore: content.totalScore,
        adminID: adminID,
        isArchive: isArchived
      };
      
      console.log('Exercise ID:', content.exerciseID);
      console.log('Update data:', updateData);
      
      const response = await axios.put(`${API_BASE_URL}/exercises.php/${content.exerciseID}`, updateData);
      console.log('Update response:', response.data);
      
      // Refresh the content list
      console.log('Fetching updated content list...');
      await fetchContents();
      console.log('Content list refreshed');
      
      showToast(`Exercise "${content.exerciseID}" ${newStatus === 'Archived' ? 'archived' : 'unarchived'} successfully!`, 'success');
      setShowConfirmModal(false);
    } catch (error) {
      console.error('Error updating exercise:', error);
      console.error('Error response:', error.response?.data);
      console.error('Error status:', error.response?.status);
      
      // Check for foreign key constraint error
      const errorMessage = error.response?.data?.error || error.message || 'Unknown error occurred';
      if (errorMessage.includes('foreign key constraint') || errorMessage.includes('adminID')) {
        handleSessionExpired();
      } else {
        showToast(`Failed to update exercise "${content.exerciseID}": ${errorMessage}`, 'error');
      }
    }
  };

  const formatDate = (dateString) => {
    if (!dateString) return 'N/A';
    return new Date(dateString).toLocaleDateString('en-MY');
  };

  // Pagination calculations
  const totalPages = Math.ceil(filteredContents.length / itemsPerPage);
  const startIndex = (currentPage - 1) * itemsPerPage;
  const endIndex = startIndex + itemsPerPage;
  const paginatedContents = filteredContents.slice(startIndex, endIndex);

  const handlePageChange = (page) => {
    setCurrentPage(page);
  };

  const handleItemsPerPageChange = (newItemsPerPage) => {
    setItemsPerPage(newItemsPerPage);
    setCurrentPage(1);
  };

  return (
    <div className="content-management">
      {/* Toast Notification */}
      {toast.show && (
        <div className={`toast-notification toast-${toast.type}`}>
          {toast.message}
        </div>
      )}

      <div className="filters-wrapper">
        <div className="search-filter-container">
          <div className="search-bar">
            <Search size={20} />
            <input
              type="text"
              placeholder="Search by title..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>
          <div className="filter-item filter-compact">
            <label>Category:</label>
            <select 
              value={filterType} 
              onChange={(e) => setFilterType(e.target.value)}
            >
              <option value="all">All Categories</option>
              {categories && Array.isArray(categories) && categories.map(cat => (
                <option key={cat.categoryID} value={cat.categoryID}>
                  {cat.categoryName}
                </option>
              ))}
            </select>
          </div>
          <div className="filter-item filter-compact">
            <label>Level:</label>
            <select 
              value={filterLevel} 
              onChange={(e) => setFilterLevel(e.target.value)}
            >
              <option value="all">All Levels</option>
              <option value="Beginner">Beginner</option>
              <option value="Intermediate">Intermediate</option>
              <option value="Advanced">Advanced</option>
            </select>
          </div>
          <div className="filter-item filter-compact">
            <label>Status:</label>
            <select 
              value={filterStatus} 
              onChange={(e) => setFilterStatus(e.target.value)}
            >
              <option value="all">All Status</option>
              <option value="active">Active Only</option>
              <option value="archived">Archived Only</option>
            </select>
          </div>
          <button 
            className="btn-clear-filters" 
            onClick={handleClearFilters}
            title="Clear all filters"
          >
            <FilterX size={20} />
          </button>
          <button className="btn-add" onClick={handleAdd} title="Add New Exercise">
            <Plus size={18} />
            Add Exercise
          </button>
        </div>
      </div>

      {loading ? (
        <div className="loading">Loading exercises...</div>
      ) : (
        <div className="table-container">
          <table className="contents-table">
            <thead>
              <tr>
                <th onClick={() => handleSort('exerciseID')} className="sortable">
                  Exercise ID {sortConfig.key === 'exerciseID' && (sortConfig.direction === 'asc' ? '↑' : '↓')}
                </th>
                <th onClick={() => handleSort('title')} className="sortable">
                  Title {sortConfig.key === 'title' && (sortConfig.direction === 'asc' ? '↑' : '↓')}
                </th>
                <th onClick={() => handleSort('categoryName')} className="sortable">
                  Category {sortConfig.key === 'categoryName' && (sortConfig.direction === 'asc' ? '↑' : '↓')}
                </th>
                <th onClick={() => handleSort('difficultyLevel')} className="sortable">
                  Difficulty Level {sortConfig.key === 'difficultyLevel' && (sortConfig.direction === 'asc' ? '↑' : '↓')}
                </th>
                <th onClick={() => handleSort('totalScore')} className="sortable">
                  Total Score {sortConfig.key === 'totalScore' && (sortConfig.direction === 'asc' ? '↑' : '↓')}
                </th>
                <th onClick={() => handleSort('isArchive')} className="sortable">
                  Status {sortConfig.key === 'isArchive' && (sortConfig.direction === 'asc' ? '↑' : '↓')}
                </th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {paginatedContents.length === 0 ? (
                <tr>
                  <td colSpan="7" style={{ textAlign: 'center', padding: '40px' }}>
                    No exercises found
                  </td>
                </tr>
              ) : (
                paginatedContents.map(content => (
                  <tr key={content.exerciseID}>
                    <td>{content.exerciseID}</td>
                    <td>{content.title}</td>
                    <td>{content.categoryName || 'N/A'}</td>
                    <td>{content.difficultyLevel}</td>
                    <td>{content.totalScore || 0}</td>
                    <td>
                      <span className={`status-badge ${content.isArchive === 0 ? 'active' : 'archived'}`}>
                        {content.isArchive === 0 ? 'Active' : 'Archived'}
                      </span>
                    </td>
                    <td>
                      <div className="action-buttons">
                        <button
                          className="btn-icon btn-view"
                          onClick={() => handleView(content)}
                          title="View Details"
                        >
                          <Eye size={16} />
                        </button>
                        <button
                          className="btn-icon btn-edit"
                          onClick={() => handleEdit(content)}
                          title="Edit Exercise"
                        >
                          <Edit2 size={16} />
                        </button>
                        {content.isArchive == 0 ? (
                          <button
                            className="btn-icon btn-archive"
                            onClick={() => openConfirmModal({ type: 'archive' }, content)}
                            title="Archive Exercise"
                          >
                            <Archive size={16} />
                          </button>
                        ) : (
                          <button
                            className="btn-icon btn-unarchive"
                            onClick={() => openConfirmModal({ type: 'unarchive' }, content)}
                            title="Unarchive Exercise"
                          >
                            <ArchiveRestore size={16} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Pagination */}
      {!loading && filteredContents.length > 0 && (
        <Pagination
          currentPage={currentPage}
          totalPages={totalPages}
          totalItems={filteredContents.length}
          itemsPerPage={itemsPerPage}
          onPageChange={handlePageChange}
          onItemsPerPageChange={handleItemsPerPageChange}
        />
      )}

      {/* View Modal */}
      {showViewModal && selectedContent && (
        <div className="modal-overlay" onClick={() => setShowViewModal(false)}>
          <div className="modal-content modal-large" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Exercise Details</h3>
              <button className="close-btn" onClick={() => setShowViewModal(false)}>
                <X size={24} />
              </button>
            </div>
            <div className="modal-body">
              {/* Exercise Info */}
              <div className="section-header">
                <h4>Exercise Information</h4>
              </div>
              
              <div className="detail-row">
                <strong>Exercise ID:</strong>
                <span>{selectedContent.exerciseID}</span>
              </div>
              <div className="detail-row">
                <strong>Title:</strong>
                <span>{selectedContent.title}</span>
              </div>
              <div className="detail-row">
                <strong>Category:</strong>
                <span>{selectedContent.categoryName || 'N/A'}</span>
              </div>
              <div className="detail-row">
                <strong>Exercise Type:</strong>
                <span>{selectedContent.exerciseType || 'Multiple Choice'}</span>
              </div>
              <div className="detail-row">
                <strong>Difficulty Level:</strong>
                <span>{selectedContent.difficultyLevel}</span>
              </div>
              <div className="detail-row">
                <strong>Total Score:</strong>
                <span>{selectedContent.totalScore || 0}</span>
              </div>
              <div className="detail-row">
                <strong>Status:</strong>
                <span className={`status-badge ${selectedContent.isArchive === 0 ? 'active' : 'archived'}`}>
                  {selectedContent.isArchive === 0 ? 'Active' : 'Archived'}
                </span>
              </div>
              <div className="detail-row">
                <strong>Admin ID:</strong>
                <span>{selectedContent.adminID || 'N/A'}</span>
              </div>

              {/* Questions Section */}
              {selectedContent.questions && selectedContent.questions.length > 0 && (
                <>
                  <div className="section-header" style={{ marginTop: '24px' }}>
                    <h4>Questions ({selectedContent.questions.length})</h4>
                  </div>

                  {selectedContent.questions.map((question, qIndex) => (
                    <div key={qIndex} className="question-view-block">
                      <div className="question-view-header">
                        <h5>Question {qIndex + 1}</h5>
                        <span className="marks-badge">{question.marks} {question.marks === 1 ? 'mark' : 'marks'}</span>
                      </div>

                      <div className="question-view-content">
                        <div className="view-field">
                          <strong>Question:</strong>
                          <p>{question.questionText}</p>
                        </div>

                        {question.explanation && (
                          <div className="view-field">
                            <strong>Explanation:</strong>
                            <p>{question.explanation}</p>
                          </div>
                        )}

                        <div className="view-field">
                          <strong>Answers:</strong>
                          <div className="options-view-list">
                            {question.options && question.options.map((option, optIndex) => (
                              <div 
                                key={optIndex} 
                                className={`option-view-item ${option.label === question.correctAnswer ? 'correct-answer' : ''}`}
                              >
                                <span className="option-view-label">{option.label}</span>
                                <span className="option-view-text">{option.text}</span>
                                {option.label === question.correctAnswer && (
                                  <span className="correct-badge">✓ Correct</span>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </>
              )}
            </div>
            <div className="modal-footer">
              <button className="btn-cancel" onClick={() => setShowViewModal(false)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Modal */}
      {showEditModal && selectedContent && (
        <div className="modal-overlay" onClick={handleCloseEditModal}>
          <div className="modal-content modal-large" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Edit Exercise</h3>
              <button className="close-btn" onClick={handleCloseEditModal}>
                <X size={24} />
              </button>
            </div>
            <div className="modal-body">
              {/* Error Summary */}
              {Object.keys(errors).length > 0 && (
                <div className="error-summary">
                  <h4>⚠ Please fix the following errors:</h4>
                  <ul>
                    {Object.entries(errors).map(([key, message]) => (
                      <li key={key}>{message}</li>
                    ))}
                  </ul>
                </div>
              )}
              
              {/* Exercise Info Section */}
              <div className="section-header">
                <h4>Exercise Info</h4>
              </div>
              
              <div className="form-group">
                <label>Exercise Title *</label>
                <input
                  type="text"
                  name="title"
                  value={formData.title}
                  onChange={(e) => {
                    handleInputChange(e);
                    if (errors.title) {
                      setErrors(prev => ({ ...prev, title: '' }));
                    }
                  }}
                  placeholder="Enter exercise title"
                  required
                  className={errors.title ? 'error' : ''}
                />
                {errors.title && <span className="error-message">{errors.title}</span>}
              </div>
              
              <div className="form-row">
                <div className="form-group">
                  <label>Category *</label>
                  <select
                    name="categoryID"
                    value={formData.categoryID}
                    onChange={(e) => {
                      handleInputChange(e);
                      if (errors.categoryID) {
                        setErrors(prev => ({ ...prev, categoryID: '' }));
                      }
                    }}
                    required
                    className={errors.categoryID ? 'error' : ''}
                  >
                    <option value="">-- Select Category --</option>
                    {categories && Array.isArray(categories) && categories.map(cat => (
                      <option key={cat.categoryID} value={cat.categoryID}>
                        {cat.categoryName}
                      </option>
                    ))}
                  </select>
                  {errors.categoryID && <span className="error-message">{errors.categoryID}</span>}
                </div>

                <div className="form-group">
                  <label>Exercise Type *</label>
                  <select
                    name="exerciseType"
                    value={formData.exerciseType}
                    onChange={handleInputChange}
                    required
                  >
                    <option value="Multiple Choice">Multiple Choice</option>
                    <option value="Fill in the Blank">Fill in the Blank</option>
                  </select>
                </div>
              </div>
              
              <div className="form-row">
                <div className="form-group">
                  <label>Difficulty Level *</label>
                  <select
                    name="difficultyLevel"
                    value={formData.difficultyLevel}
                    onChange={handleInputChange}
                    required
                  >
                    <option value="Beginner">Beginner</option>
                    <option value="Intermediate">Intermediate</option>
                    <option value="Advanced">Advanced</option>
                  </select>
                </div>
                
                <div className="form-group">
                  <label>Total Score</label>
                  <input
                    type="number"
                    name="totalScore"
                    value={questions.reduce((sum, q) => {
                      const marks = parseInt(q.marks || 0);
                      return sum + (marks > 0 ? marks : 0);
                    }, 0)}
                    readOnly
                    disabled
                  />
                </div>
              </div>

              {/* Questions Section */}
              <div className="section-header">
                <h4>Questions</h4>
                <button type="button" className="btn-add-small" onClick={addQuestion}>
                  <Plus size={16} /> Add Question
                </button>
              </div>

              {questions.map((question, qIndex) => (
                <div key={qIndex} className="question-block">
                  <div className="question-header">
                    <h5>Question {qIndex + 1}</h5>
                    {questions.length > 1 && (
                      <button 
                        type="button" 
                        className="btn-remove" 
                        onClick={() => removeQuestion(qIndex)}
                        title="Remove Question"
                      >
                        ✕
                      </button>
                    )}
                  </div>

                  <div className="form-group">
                    <label>Question Text *</label>
                    <textarea
                      value={question.questionText}
                      onChange={(e) => handleQuestionChange(qIndex, 'questionText', e.target.value)}
                      placeholder={formData.exerciseType === 'Fill in the Blank' 
                        ? "Enter the question text (use _____ for blanks)" 
                        : "Enter the question"}
                      rows="3"
                      className={errors[`question_${qIndex}_text`] ? 'error' : ''}
                      required
                    />
                    {errors[`question_${qIndex}_text`] && <span className="error-message">{errors[`question_${qIndex}_text`]}</span>}
                  </div>

                  <div className="form-group">
                    <label>Explanation</label>
                    <textarea
                      value={question.explanation}
                      onChange={(e) => handleQuestionChange(qIndex, 'explanation', e.target.value)}
                      placeholder="Explain the answer"
                      rows="2"
                    />
                  </div>

                  <div className="form-group">
                    <label>Marks *</label>
                    <input
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]+"
                      value={question.marks}
                      onChange={(e) => handleQuestionChange(qIndex, 'marks', e.target.value)}
                      placeholder="Enter positive integer"
                      className={errors[`question_${qIndex}_marks`] ? 'error' : ''}
                      required
                    />
                    {errors[`question_${qIndex}_marks`] && <span className="error-message">{errors[`question_${qIndex}_marks`]}</span>}
                  </div>

                  {/* Multiple Choice Options */}
                  {formData.exerciseType === 'Multiple Choice' && (
                    <>
                      <div className="options-section">
                        <div className="section-header-small">
                          <label>Options *</label>
                          <button 
                            type="button" 
                            className="btn-add-option" 
                            onClick={() => addOption(qIndex)}
                          >
                            <Plus size={14} /> Add Option
                          </button>
                        </div>

                        <div className="options-list">
                          {question.options.map((option, optIndex) => (
                            <div key={optIndex} className="option-item">
                              <span className="option-label">{option.label}</span>
                              <input
                                type="text"
                                value={option.text}
                                onChange={(e) => handleOptionChange(qIndex, optIndex, e.target.value)}
                                placeholder={`Enter option ${option.label}`}
                                className={errors[`question_${qIndex}_option_${optIndex}`] ? 'error' : ''}
                                required
                              />
                              {errors[`question_${qIndex}_option_${optIndex}`] && <span className="error-message">{errors[`question_${qIndex}_option_${optIndex}`]}</span>}
                              {question.options.length > 2 && (
                                <button
                                  type="button"
                                  className="btn-remove-option"
                                  onClick={() => removeOption(qIndex, optIndex)}
                                  title="Remove option"
                                >
                                  ✕
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>

                      <div className="form-group">
                        <label>Correct Answer *</label>
                        <select
                          value={question.correctAnswer}
                          onChange={(e) => handleQuestionChange(qIndex, 'correctAnswer', e.target.value)}
                          className={errors[`question_${qIndex}_correct`] ? 'error' : ''}
                          required
                        >
                          {question.options.map((option) => (
                            <option key={option.label} value={option.label}>
                              {option.label}
                            </option>
                          ))}
                        </select>
                        {errors[`question_${qIndex}_correct`] && <span className="error-message">{errors[`question_${qIndex}_correct`]}</span>}
                      </div>
                    </>
                  )}

                  {/* Fill in the Blank Answers */}
                  {formData.exerciseType === 'Fill in the Blank' && (
                    <div className="options-section">
                      <div className="section-header-small">
                        <label>Correct Answer *</label>
                        <button 
                          type="button" 
                          className="btn-add-option" 
                          onClick={() => addOption(qIndex)}
                        >
                          <Plus size={14} /> Add Blank
                        </button>
                      </div>

                      <div className="options-list">
                        {question.options.map((option, optIndex) => (
                          <div key={optIndex} className="option-item">
                            <span className="option-label">{option.label}</span>
                            <input
                              type="text"
                              value={option.text}
                              onChange={(e) => handleOptionChange(qIndex, optIndex, e.target.value)}
                              placeholder={`Correct answer for blank ${option.label}`}
                              className={errors[`question_${qIndex}_option_${optIndex}`] ? 'error' : ''}
                              required
                            />
                            {errors[`question_${qIndex}_option_${optIndex}`] && <span className="error-message">{errors[`question_${qIndex}_option_${optIndex}`]}</span>}
                            {question.options.length > 1 && (
                              <button
                                type="button"
                                className="btn-remove-option"
                                onClick={() => removeOption(qIndex, optIndex)}
                                title="Remove blank"
                              >
                                ✕
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
            <div className="modal-footer">
              <button className="btn-cancel" onClick={handleCloseEditModal}>
                Cancel
              </button>
              <button className="btn-confirm" onClick={handleSaveEdit}>
                Save Changes
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add Modal */}
      {showAddModal && (
        <div className="modal-overlay" onClick={handleCloseAddModal}>
          <div className="modal-content modal-large" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Add New Exercise</h3>
              <button className="close-btn" onClick={handleCloseAddModal}>
                <X size={24} />
              </button>
            </div>
            <div className="modal-body">
              {/* Error Summary */}
              {Object.keys(errors).length > 0 && (
                <div className="error-summary">
                  <h4>⚠ Please fix the following errors:</h4>
                  <ul>
                    {Object.entries(errors).map(([key, message]) => (
                      <li key={key}>{message}</li>
                    ))}
                  </ul>
                </div>
              )}
              
              {/* Exercise Info Section */}
              <div className="section-header">
                <h4>Exercise Info</h4>
              </div>
              
              <div className="form-group">
                <label>Exercise Title *</label>
                <input
                  type="text"
                  name="title"
                  value={formData.title}
                  onChange={(e) => {
                    handleInputChange(e);
                    if (errors.title) {
                      setErrors(prev => ({ ...prev, title: '' }));
                    }
                  }}
                  placeholder="Enter exercise title"
                  required
                  className={errors.title ? 'error' : ''}
                />
                {errors.title && <span className="error-message">{errors.title}</span>}
              </div>
              
              <div className="form-row">
                <div className="form-group">
                  <label>Category *</label>
                  <select
                    name="categoryID"
                    value={formData.categoryID}
                    onChange={(e) => {
                      handleInputChange(e);
                      if (errors.categoryID) {
                        setErrors(prev => ({ ...prev, categoryID: '' }));
                      }
                    }}
                    required
                    className={errors.categoryID ? 'error' : ''}
                  >
                    <option value="">-- Select Category --</option>
                    {categories && Array.isArray(categories) && categories.map(cat => (
                      <option key={cat.categoryID} value={cat.categoryID}>
                        {cat.categoryName}
                      </option>
                    ))}
                  </select>
                  {errors.categoryID && <span className="error-message">{errors.categoryID}</span>}
                </div>

                <div className="form-group">
                  <label>Exercise Type *</label>
                  <select
                    name="exerciseType"
                    value={formData.exerciseType}
                    onChange={handleInputChange}
                    required
                  >
                    <option value="Multiple Choice">Multiple Choice</option>
                    <option value="Fill in the Blank">Fill in the Blank</option>
                  </select>
                </div>
              </div>
              
              <div className="form-row">
                <div className="form-group">
                  <label>Difficulty Level *</label>
                  <select
                    name="difficultyLevel"
                    value={formData.difficultyLevel}
                    onChange={handleInputChange}
                    required
                  >
                    <option value="Beginner">Beginner</option>
                    <option value="Intermediate">Intermediate</option>
                    <option value="Advanced">Advanced</option>
                  </select>
                </div>
                
                <div className="form-group">
                  <label>Total Score</label>
                  <input
                    type="number"
                    name="totalScore"
                    value={questions.reduce((sum, q) => {
                      const marks = parseInt(q.marks || 0);
                      return sum + (marks > 0 ? marks : 0);
                    }, 0)}
                    readOnly
                    disabled
                  />
                </div>
              </div>

              {/* Questions Section */}
              <div className="section-header">
                <h4>Questions</h4>
                <button type="button" className="btn-add-small" onClick={addQuestion}>
                  <Plus size={16} /> Add Question
                </button>
              </div>

              {questions.map((question, qIndex) => (
                <div key={qIndex} className="question-block">
                  <div className="question-header">
                    <h5>Question {qIndex + 1}</h5>
                    {questions.length > 1 && (
                      <button 
                        type="button" 
                        className="btn-remove" 
                        onClick={() => removeQuestion(qIndex)}
                        title="Remove Question"
                      >
                        ✕
                      </button>
                    )}
                  </div>

                  <div className="form-group">
                    <label>Question Text *</label>
                    <textarea
                      value={question.questionText}
                      onChange={(e) => handleQuestionChange(qIndex, 'questionText', e.target.value)}
                      placeholder={formData.exerciseType === 'Fill in the Blank' 
                        ? "Enter the question text (use _____ for blanks)" 
                        : "Enter the question"}
                      rows="3"
                      className={errors[`question_${qIndex}_text`] ? 'error' : ''}
                      required
                    />
                    {errors[`question_${qIndex}_text`] && <span className="error-message">{errors[`question_${qIndex}_text`]}</span>}
                  </div>

                  <div className="form-group">
                    <label>Explanation</label>
                    <textarea
                      value={question.explanation}
                      onChange={(e) => handleQuestionChange(qIndex, 'explanation', e.target.value)}
                      placeholder="Explain the answer"
                      rows="2"
                    />
                  </div>

                  <div className="form-group">
                    <label>Marks *</label>
                    <input
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]+"
                      value={question.marks}
                      onChange={(e) => handleQuestionChange(qIndex, 'marks', e.target.value)}
                      placeholder="Enter positive integer"
                      className={errors[`question_${qIndex}_marks`] ? 'error' : ''}
                      required
                    />
                    {errors[`question_${qIndex}_marks`] && <span className="error-message">{errors[`question_${qIndex}_marks`]}</span>}
                  </div>

                  {/* Multiple Choice Options */}
                  {formData.exerciseType === 'Multiple Choice' && (
                    <>
                      <div className="options-section">
                        <div className="section-header-small">
                          <label>Options *</label>
                          <button 
                            type="button" 
                            className="btn-add-option" 
                            onClick={() => addOption(qIndex)}
                          >
                            <Plus size={14} /> Add Option
                          </button>
                        </div>

                        <div className="options-list">
                          {question.options.map((option, optIndex) => (
                            <div key={optIndex} className="option-item">
                              <span className="option-label">{option.label}</span>
                              <input
                                type="text"
                                value={option.text}
                                onChange={(e) => handleOptionChange(qIndex, optIndex, e.target.value)}
                                placeholder={`Enter option ${option.label}`}
                                className={errors[`question_${qIndex}_option_${optIndex}`] ? 'error' : ''}
                                required
                              />
                              {errors[`question_${qIndex}_option_${optIndex}`] && <span className="error-message">{errors[`question_${qIndex}_option_${optIndex}`]}</span>}
                              {question.options.length > 2 && (
                                <button
                                  type="button"
                                  className="btn-remove-option"
                                  onClick={() => removeOption(qIndex, optIndex)}
                                  title="Remove option"
                                >
                                  ✕
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>

                      <div className="form-group">
                        <label>Correct Answer *</label>
                        <select
                          value={question.correctAnswer}
                          onChange={(e) => handleQuestionChange(qIndex, 'correctAnswer', e.target.value)}
                          className={errors[`question_${qIndex}_correct`] ? 'error' : ''}
                          required
                        >
                          {question.options.map((option) => (
                            <option key={option.label} value={option.label}>
                              {option.label}
                            </option>
                          ))}
                        </select>
                        {errors[`question_${qIndex}_correct`] && <span className="error-message">{errors[`question_${qIndex}_correct`]}</span>}
                      </div>
                    </>
                  )}

                  {/* Fill in the Blank Answers */}
                  {formData.exerciseType === 'Fill in the Blank' && (
                    <div className="options-section">
                      <div className="section-header-small">
                        <label>Correct Answer *</label>
                        <button 
                          type="button" 
                          className="btn-add-option" 
                          onClick={() => addOption(qIndex)}
                        >
                          <Plus size={14} /> Add Blank
                        </button>
                      </div>

                      <div className="options-list">
                        {question.options.map((option, optIndex) => (
                          <div key={optIndex} className="option-item">
                            <span className="option-label">{option.label}</span>
                            <input
                              type="text"
                              value={option.text}
                              onChange={(e) => handleOptionChange(qIndex, optIndex, e.target.value)}
                              placeholder={`Correct answer for blank ${option.label}`}
                              className={errors[`question_${qIndex}_option_${optIndex}`] ? 'error' : ''}
                              required
                            />
                            {errors[`question_${qIndex}_option_${optIndex}`] && <span className="error-message">{errors[`question_${qIndex}_option_${optIndex}`]}</span>}
                            {question.options.length > 1 && (
                              <button
                                type="button"
                                className="btn-remove-option"
                                onClick={() => removeOption(qIndex, optIndex)}
                                title="Remove blank"
                              >
                                ✕
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
            <div className="modal-footer">
              <button className="btn-cancel" onClick={handleCloseAddModal}>
                Cancel
              </button>
              <button className="btn-confirm" onClick={handleSaveNew}>
                Create Exercise
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Modal */}
      {showConfirmModal && selectedContent && confirmAction && (
        <div className="modal-overlay" onClick={() => setShowConfirmModal(false)}>
          <div className="modal-content confirm-modal" onClick={(e) => e.stopPropagation()}>
            <div className={`modal-header ${confirmAction.type === 'archive' ? 'confirm-deactivate' : 'confirm-activate'}`}>
              {confirmAction.type === 'archive' ? (
                <Archive size={28} />
              ) : (
                <ArchiveRestore size={28} />
              )}
              <h3>{confirmAction.type === 'archive' ? 'Archive Exercise' : 'Unarchive Exercise'}</h3>
              <button className="close-btn" onClick={() => setShowConfirmModal(false)}>
                <X size={24} />
              </button>
            </div>
            <div className="modal-body confirm-body">
              <div className="confirm-message">
                <p className="confirm-question">
                  {confirmAction.type === 'archive' 
                    ? 'Are you sure you want to archive this exercise?' 
                    : 'Are you sure you want to unarchive this exercise?'}
                </p>
                <div className="confirm-user-info">
                  <div className="info-row">
                    <strong>Exercise ID:</strong>
                    <span>{selectedContent.exerciseID}</span>
                  </div>
                  <div className="info-row">
                    <strong>Title:</strong>
                    <span>{selectedContent.title}</span>
                  </div>
                  <div className="info-row">
                    <strong>Category:</strong>
                    <span>{selectedContent.categoryName || 'N/A'}</span>
                  </div>
                  <div className="info-row">
                    <strong>Current Status:</strong>
                    <span className={`status-badge ${selectedContent.isArchive === 0 ? 'active' : 'archived'}`}>
                      {selectedContent.isArchive === 0 ? 'Active' : 'Archived'}
                    </span>
                  </div>
                </div>
                {confirmAction.type === 'archive' ? (
                  <div className="confirm-note deactivate-note">
                    <strong>⚠ Note:</strong> This exercise will be hidden from users.
                  </div>
                ) : (
                  <div className="confirm-note activate-note">
                    <strong>✓ Note:</strong> This exercise will be visible to users again.
                  </div>
                )}
              </div>
            </div>
            <div className="modal-footer">
              <button 
                className={`btn-confirm ${confirmAction.type === 'archive' ? 'btn-danger' : ''}`}
                onClick={handleConfirm}
              >
                {confirmAction.type === 'archive' ? (
                  <>
                    <Archive size={18} />
                    Yes, Archive
                  </>
                ) : (
                  <>
                    <ArchiveRestore size={18} />
                    Yes, Unarchive
                  </>
                )}
              </button>
              <button className="btn-cancel" onClick={() => setShowConfirmModal(false)}>
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ContentManagement;





