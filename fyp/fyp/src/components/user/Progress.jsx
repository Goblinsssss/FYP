import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import UserSidebar from './UserSidebar';
import UserTopBar from '../shared/UserTopBar';
import Pagination from '../shared/Pagination';
import axios from 'axios';
import API_BASE_URL from '../../utils/apiConfig';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  Title,
  Tooltip,
  Legend,
  ArcElement,
  Filler
} from 'chart.js';
import { Line, Bar, Doughnut } from 'react-chartjs-2';
import { Download, TrendingUp, Award, BookOpen, Brain, Loader } from 'lucide-react';
import '../../styles/Progress.css';
import '../../styles/Common.css';
import '../../styles/LoadingSpinner.css';
import jsPDF from 'jspdf';
import 'jspdf-autotable';

// Register Chart.js components
ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  Title,
  Tooltip,
  Legend,
  ArcElement,
  Filler
);

const Progress = ({ onLogout }) => {
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [loading, setLoading] = useState(true);
  const [progressData, setProgressData] = useState(null);
  const [activeTab, setActiveTab] = useState('quizzes');
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);

  const token = localStorage.getItem('token');

  // Toast notification state
  const [toast, setToast] = useState({ show: false, message: '', type: '' });

  // Toast notification function
  const showToast = (message, type = 'success') => {
    setToast({ show: true, message, type });
    setTimeout(() => {
      setToast({ show: false, message: '', type: '' });
    }, 3000);
  };

  useEffect(() => {
    fetchProgressData();
  }, []);

  const fetchProgressData = async () => {
    try {
      setLoading(true);
      const response = await axios.get(`${API_BASE_URL}/user-progress.php`, {
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });

      if (response.data.success) {
        setProgressData(response.data);
      } else {
        showToast(response.data.error || 'Failed to load progress data', 'error');
      }
    } catch (err) {
      console.error('Error fetching progress:', err);
      console.error('Error response:', err.response?.data);
      showToast('Failed to load progress data', 'error');
    } finally {
      setLoading(false);
    }
  };

  const downloadPDFReport = () => {
    if (!progressData || !progressData.hasData) {
      alert('No data available to include in the report.');
      return;
    }

    const doc = new jsPDF();
    let yOffset = 10;

    doc.setFontSize(20);
    doc.text('Grammar Learning Progress Report', 10, yOffset);
    yOffset += 10;

    doc.setFontSize(12);
    doc.text(`Report Date: ${new Date().toLocaleDateString()}`, 10, yOffset);
    yOffset += 10;

    // User Info
    doc.setFontSize(16);
    doc.text('User Information', 10, yOffset);
    yOffset += 8;
    doc.setFontSize(12);
    doc.text(`Name: ${progressData.user.name}`, 10, yOffset);
    yOffset += 7;
    doc.text(`Email: ${progressData.user.email}`, 10, yOffset);
    yOffset += 7;
    doc.text(`Current Level: ${progressData.user.learning_level}`, 10, yOffset);
    yOffset += 10;

    // Grammar Proficiency Score
    doc.setFontSize(16);
    doc.text('Grammar Proficiency Score', 10, yOffset);
    yOffset += 8;
    doc.setFontSize(24);
    doc.text(`${progressData.proficiencyScore.toFixed(2)}%`, 10, yOffset);
    yOffset += 15;
    doc.setFontSize(12);
    doc.text(`Based on ${progressData.totalAttempts} attempts`, 10, yOffset);
    yOffset += 10;

    // Quick Stats
    doc.setFontSize(16);
    doc.text('Quick Statistics', 10, yOffset);
    yOffset += 8;
    const stats = [
      ['Quiz Attempts', progressData.quizAttempts.length],
      ['Exercise Attempts', progressData.exerciseAttempts.length],
      ['Topics Covered', progressData.topicTrends.length],
      ['Total XP', progressData.user.total_xp],
      ['Total Points', progressData.user.point]
    ];
    doc.autoTable({
      startY: yOffset,
      head: [['Metric', 'Value']],
      body: stats,
      theme: 'grid',
      styles: { fontSize: 10, cellPadding: 2 },
      headStyles: { fillColor: [30, 60, 114] },
      margin: { left: 10, right: 10 }
    });
    yOffset = doc.autoTable.previous.finalY + 10;

    // Performance Trend
    doc.addPage();
    yOffset = 10;
    doc.setFontSize(16);
    doc.text('Performance Trend Over Time', 10, yOffset);
    yOffset += 8;
    doc.setFontSize(12);
    doc.text('Chart data summary (actual chart not rendered in PDF for brevity):', 10, yOffset);
    yOffset += 7;
    doc.autoTable({
      startY: yOffset,
      head: [['Date', 'Grammar Score (%)']],
      body: progressData.dailyTrend.map(item => [item.date, item.score.toFixed(2)]),
      theme: 'grid',
      styles: { fontSize: 10, cellPadding: 2 },
      headStyles: { fillColor: [30, 60, 114] },
      margin: { left: 10, right: 10 }
    });
    yOffset = doc.autoTable.previous.finalY + 10;

    // Quiz Correctness Trend
    doc.addPage();
    yOffset = 10;
    doc.setFontSize(16);
    doc.text('Quiz Correctness Trend', 10, yOffset);
    yOffset += 8;
    doc.setFontSize(12);
    doc.text('Chart data summary (actual chart not rendered in PDF for brevity):', 10, yOffset);
    yOffset += 7;
    doc.autoTable({
      startY: yOffset,
      head: [['Date', 'Correctness (%)']],
      body: (progressData.quizCorrectnessTrend || []).map(item => [item.date, item.correctness.toFixed(2)]),
      theme: 'grid',
      styles: { fontSize: 10, cellPadding: 2 },
      headStyles: { fillColor: [30, 60, 114] },
      margin: { left: 10, right: 10 }
    });
    yOffset = doc.autoTable.previous.finalY + 10;

    // Exercise Correctness Trend
    doc.addPage();
    yOffset = 10;
    doc.setFontSize(16);
    doc.text('Exercise Correctness Trend', 10, yOffset);
    yOffset += 8;
    doc.setFontSize(12);
    doc.text('Chart data summary (actual chart not rendered in PDF for brevity):', 10, yOffset);
    yOffset += 7;
    doc.autoTable({
      startY: yOffset,
      head: [['Date', 'Correctness (%)']],
      body: (progressData.exerciseCorrectnessTrend || []).map(item => [item.date, item.correctness.toFixed(2)]),
      theme: 'grid',
      styles: { fontSize: 10, cellPadding: 2 },
      headStyles: { fillColor: [30, 60, 114] },
      margin: { left: 10, right: 10 }
    });
    yOffset = doc.autoTable.previous.finalY + 10;

    // Top Topics Performance
    doc.addPage();
    yOffset = 10;
    doc.setFontSize(16);
    doc.text('Top Topics Performance', 10, yOffset);
    yOffset += 8;
    doc.setFontSize(12);
    doc.text('Chart data summary (actual chart not rendered in PDF for brevity):', 10, yOffset);
    yOffset += 7;
    doc.autoTable({
      startY: yOffset,
      head: [['Category', 'Average Score (%)']],
      body: progressData.topicTrends.map(item => [item.category, item.averageScore.toFixed(2)]),
      theme: 'grid',
      styles: { fontSize: 10, cellPadding: 2 },
      headStyles: { fillColor: [30, 60, 114] },
      margin: { left: 10, right: 10 }
    });
    yOffset = doc.autoTable.previous.finalY + 10;

    // Recent Activity
    doc.addPage();
    yOffset = 10;
    doc.setFontSize(16);
    doc.text('Recent Activity (Quizzes)', 10, yOffset);
    yOffset += 8;
    doc.autoTable({
      startY: yOffset,
      head: [['Title', 'Category', 'Difficulty', 'Score', 'Max Score', 'Date']],
      body: progressData.quizAttempts.map(attempt => [
        attempt.quizTitle,
        attempt.categoryName,
        attempt.difficultyLevel,
        attempt.score,
        attempt.maxScore,
        new Date(attempt.dateAttempted).toLocaleDateString()
      ]),
      theme: 'grid',
      styles: { fontSize: 8, cellPadding: 1 },
      headStyles: { fillColor: [30, 60, 114] },
      margin: { left: 10, right: 10 }
    });
    yOffset = doc.autoTable.previous.finalY + 10;

    doc.setFontSize(16);
    doc.text('Recent Activity (Exercises)', 10, yOffset);
    yOffset += 8;
    doc.autoTable({
      startY: yOffset,
      head: [['Title', 'Category', 'Difficulty', 'Score', 'Max Score', 'Date']],
      body: progressData.exerciseAttempts.map(attempt => [
        attempt.exerciseTitle,
        attempt.categoryName,
        attempt.difficultyLevel,
        attempt.score,
        attempt.maxScore,
        new Date(attempt.dateAttempted).toLocaleDateString()
      ]),
      theme: 'grid',
      styles: { fontSize: 8, cellPadding: 1 },
      headStyles: { fillColor: [30, 60, 114] },
      margin: { left: 10, right: 10 }
    });

    doc.save('progress_report.pdf');
  };

  if (loading) {
    return (
      <div className="user-page-layout">
        <UserSidebar onLogout={onLogout} sidebarOpen={sidebarOpen} setSidebarOpen={setSidebarOpen} />
        <div className="user-page-content">
          <div className="loading-state">
            <div className="spinner"></div>
            <p>Loading progress data...</p>
          </div>
        </div>
      </div>
    );
  }

  if (!progressData || (!progressData.quizAttempts.length && !progressData.exerciseAttempts.length)) {
    return (
      <div className="user-page-layout">
        <UserSidebar onLogout={onLogout} sidebarOpen={sidebarOpen} setSidebarOpen={setSidebarOpen} />
        <div className="user-page-content">
          <UserTopBar
            title="My Progress"
            user={progressData?.userInfo || null}
            onLogout={onLogout}
          />
          <div className="learning-content">
            <div className="empty-state">
              <BookOpen size={64} />
              <h2>No Progress Data Available Yet</h2>
              <p>Complete a quiz or exercise to start tracking your progress!</p>
              <button className="primary-btn" onClick={() => navigate('/quizzes')}>Go to Quizzes</button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const performanceTrendData = {
    labels: (progressData.dailyTrend || []).map(item => item.date),
    datasets: [
      {
        label: 'Grammar Score (%)',
        data: (progressData.dailyTrend || []).map(item => item.score),
        borderColor: '#1e3c72',
        backgroundColor: 'rgba(30, 60, 114, 0.1)',
        tension: 0.3,
        fill: true,
        pointRadius: 3,
        pointBackgroundColor: '#1e3c72',
      },
    ],
  };

  const quizCorrectnessTrendData = {
    labels: (progressData.quizCorrectnessTrend || []).map(item => item.date),
    datasets: [
      {
        label: 'Quiz Correctness (%)',
        data: (progressData.quizCorrectnessTrend || []).map(item => item.correctness),
        borderColor: '#2a5298',
        backgroundColor: 'rgba(42, 82, 152, 0.1)',
        tension: 0.3,
        fill: true,
        pointRadius: 3,
        pointBackgroundColor: '#2a5298',
      },
    ],
  };

  const exerciseCorrectnessTrendData = progressData.exerciseCorrectnessTrend ? {
    labels: (progressData.exerciseCorrectnessTrend || []).map(item => item.date),
    datasets: [
      {
        label: 'Exercise Correctness (%)',
        data: (progressData.exerciseCorrectnessTrend || []).map(item => item.correctness),
        borderColor: '#10b981',
        backgroundColor: 'rgba(16, 185, 129, 0.1)',
        tension: 0.3,
        fill: true,
        pointRadius: 3,
        pointBackgroundColor: '#10b981',
      },
    ],
  } : null;

  const topicTrendsData = {
    labels: progressData.topicTrends.map(item => item.category),
    datasets: [
      {
        label: 'Average Score (%)',
        data: progressData.topicTrends.map(item => item.averageScore),
        backgroundColor: '#1e3c72',
      },
    ],
  };

  const chartOptions = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: {
        position: 'top',
      },
      tooltip: {
        mode: 'index',
        intersect: false,
      },
    },
    scales: {
      y: {
        beginAtZero: true,
        max: 100,
        title: {
          display: true,
          text: 'Percentage (%)'
        }
      },
      x: {
        title: {
          display: true,
          text: 'Date'
        }
      }
    }
  };

  return (
    <div className="user-page-layout">
      <UserSidebar onLogout={onLogout} sidebarOpen={sidebarOpen} setSidebarOpen={setSidebarOpen} />
      <div className="user-page-content">
        {/* Toast Notification */}
        {toast.show && (
          <div className={`toast-notification toast-${toast.type}`}>
            {toast.message}
          </div>
        )}

        <UserTopBar
          title="My Progress"
          user={progressData?.userInfo || null}
          actions={
            <button 
              className="export-btn" 
              onClick={downloadPDFReport}
              style={{ 
                background: '#1e3c72', 
                color: 'white', 
                border: 'none', 
                padding: '8px 16px', 
                borderRadius: '6px', 
                cursor: 'pointer', 
                display: 'flex', 
                alignItems: 'center', 
                gap: '8px',
                fontWeight: 600,
                fontSize: '14px',
                transition: 'all 0.2s ease'
              }}
              onMouseEnter={(e) => e.target.style.background = '#2a5298'}
              onMouseLeave={(e) => e.target.style.background = '#1e3c72'}
            >
              <Download size={18} />
              Export Report
            </button>
          }
        />

        {loading ? (
          <div className="loading-state">
            <div className="spinner"></div>
            <p>Loading your progress data...</p>
          </div>
        ) : (
          <>
            {/* Content */}
            <div className="learning-content">
          {/* Proficiency Score Card */}
          <div className="proficiency-card">
            <div className="proficiency-icon">
              <Award size={40} />
            </div>
            <div className="proficiency-info">
              <p className="proficiency-label">Grammar Proficiency Score</p>
              <h2 className="proficiency-score">{progressData.proficiencyScore.toFixed(2)}%</h2>
              <p className="proficiency-attempts">Based on {progressData.totalAttempts} attempts</p>
            </div>
          </div>

          {/* Quick Stats Grid */}
          <div className="quick-stats-grid">
            <div className="stat-card quiz-stat-card">
              <div className="stat-icon-wrapper">
                <Brain size={28} />
              </div>
              <div className="stat-content">
                <p className="stat-label">Quiz Attempts</p>
                <p className="stat-value">{progressData.quizStats?.totalAttempts || progressData.quizAttempts.length}</p>
                <div className="stat-details">
                  <div className="stat-detail-item">
                    <strong>Score</strong>
                    <span>{progressData.quizStats?.totalScore || 0}</span>
                  </div>
                  <div className="stat-detail-item">
                    <strong>Accuracy</strong>
                    <span>{progressData.quizStats?.percentage?.toFixed(1) || 0}%</span>
                  </div>
                </div>
              </div>
            </div>
            <div className="stat-card exercise-stat-card">
              <div className="stat-icon-wrapper">
                <BookOpen size={28} />
              </div>
              <div className="stat-content">
                <p className="stat-label">Exercise Attempts</p>
                <p className="stat-value">{progressData.exerciseStats?.totalAttempts || progressData.exerciseAttempts.length}</p>
                <div className="stat-details">
                  <div className="stat-detail-item">
                    <strong>Score</strong>
                    <span>{progressData.exerciseStats?.totalScore || 0}</span>
                  </div>
                  <div className="stat-detail-item">
                    <strong>Accuracy</strong>
                    <span>{progressData.exerciseStats?.percentage?.toFixed(1) || 0}%</span>
                  </div>
                </div>
              </div>
            </div>
            <div className="stat-card topic-stat-card">
              <div className="stat-icon-wrapper">
                <TrendingUp size={28} />
              </div>
              <div className="stat-content">
                <p className="stat-label">Topics Covered</p>
                <p className="stat-value">{progressData.topicTrends.length}</p>
                <div className="stat-details">
                  <div className="stat-detail-text">Keep learning to unlock more topics!</div>
                </div>
              </div>
            </div>
            <div className="stat-card level-stat-card">
              <div className="stat-icon-wrapper">
                <Award size={28} />
              </div>
              <div className="stat-content">
                <p className="stat-label">Current Level</p>
                <p className="stat-value">{progressData.user?.learning_level || 'Beginner'}</p>
                <div className="stat-details">
                  <div className="stat-detail-item">
                    <strong>XP</strong>
                    <span>{progressData.user?.total_xp || 0}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Charts Section */}
          <div className="charts-section">
            <div className="chart-card">
              <h3>Performance Trend Over Time</h3>
              <div className="chart-container">
                <Line data={performanceTrendData} options={chartOptions} />
              </div>
            </div>
            {(progressData.quizCorrectnessTrend && progressData.quizCorrectnessTrend.length > 0) && (
              <div className="chart-card">
                <h3>Quiz Correctness Trend</h3>
                <div className="chart-container">
                  <Line data={quizCorrectnessTrendData} options={chartOptions} />
                </div>
              </div>
            )}
            {exerciseCorrectnessTrendData && (
              <div className="chart-card">
                <h3>Exercise Correctness Trend</h3>
                <div className="chart-container">
                  <Line data={exerciseCorrectnessTrendData} options={chartOptions} />
                </div>
              </div>
            )}
          </div>

          {/* Topic Trends Section */}
          <div className="topic-trends-section">
            <h2>Grammar Topic Trends</h2>
            <div className="topic-trends-grid">
              {progressData.topicTrends.length > 0 ? (
                progressData.topicTrends.map((topic, index) => (
                  <div key={index} className="topic-item">
                    <div className="topic-info">
                      <p className="topic-name">{topic.category}</p>
                      <p className="topic-completion">{topic.completed || 0}/{topic.totalAvailable || 0} done</p>
                    </div>
                    <div className="topic-stats-row">
                      <span className="topic-average">Avg: {topic.averageScore?.toFixed(1) || 0}%</span>
                    </div>
                    <div className="topic-progress-bar">
                      <div className="topic-progress-fill" style={{ width: `${topic.completionPercentage || 0}%` }}></div>
                    </div>
                  </div>
                ))
              ) : (
                <p>No topic trend data available.</p>
              )}
            </div>
          </div>

          {/* Recent Activity */}
          <div className="recent-activity-section">
            <h2>Recent Activity</h2>
            <div className="activity-tabs">
              <div
                className={`activity-tab ${activeTab === 'quizzes' ? 'active' : ''}`}
                onClick={() => {
                  setActiveTab('quizzes');
                  setCurrentPage(1); // Reset to first page when switching tabs
                }}
              >
                Quiz Attempts ({progressData.quizAttempts.length})
              </div>
              <div
                className={`activity-tab ${activeTab === 'exercises' ? 'active' : ''}`}
                onClick={() => {
                  setActiveTab('exercises');
                  setCurrentPage(1); // Reset to first page when switching tabs
                }}
              >
                Exercise Attempts ({progressData.exerciseAttempts.length})
              </div>
            </div>
            
            {/* Get current tab's data and calculate pagination */}
            {(() => {
              const currentData = activeTab === 'quizzes' ? progressData.quizAttempts : progressData.exerciseAttempts;
              const totalItems = currentData.length;
              const totalPages = Math.ceil(totalItems / itemsPerPage);
              const startIndex = (currentPage - 1) * itemsPerPage;
              const endIndex = startIndex + itemsPerPage;
              const paginatedData = currentData.slice(startIndex, endIndex);

              return (
                <>
                  <div className="activity-list">
                    {activeTab === 'quizzes' && paginatedData.length > 0 ? (
                      paginatedData.map((attempt, index) => (
                        <div key={attempt.attemptID || index} className="activity-item">
                          <div className="activity-icon quiz-icon">
                            <Brain size={20} />
                          </div>
                          <div className="activity-content">
                            <h4>{attempt.quizTitle}</h4>
                            <p>{attempt.categoryName} • {attempt.difficultyLevel}</p>
                          </div>
                          <div className="activity-score">
                            <span className="score-value">Score: {attempt.score}</span>
                            <span className="score-percentage">{attempt.percentage?.toFixed(1) || 0}%</span>
                          </div>
                          <div className="activity-date">
                            {new Date(attempt.dateAttempted).toLocaleDateString()}
                          </div>
                        </div>
                      ))
                    ) : activeTab === 'exercises' && paginatedData.length > 0 ? (
                      paginatedData.map((attempt, index) => (
                        <div key={attempt.attemptID || index} className="activity-item">
                          <div className="activity-icon exercise-icon">
                            <BookOpen size={20} />
                          </div>
                          <div className="activity-content">
                            <h4>{attempt.exerciseTitle}</h4>
                            <p>{attempt.categoryName} • {attempt.difficultyLevel}</p>
                          </div>
                          <div className="activity-score">
                            <span className="score-value">Score: {attempt.score}</span>
                            <span className="score-percentage">{attempt.percentage?.toFixed(1) || 0}%</span>
                          </div>
                          <div className="activity-date">
                            {new Date(attempt.dateAttempted).toLocaleDateString()}
                          </div>
                        </div>
                      ))
                    ) : (
                      <p className="no-activity-message">
                        No {activeTab === 'quizzes' ? 'quiz' : 'exercise'} attempts yet.
                      </p>
                    )}
        </div>

                  {/* Pagination */}
                  {totalItems > 0 && (
                    <Pagination
                      currentPage={currentPage}
                      totalPages={totalPages}
                      totalItems={totalItems}
                      itemsPerPage={itemsPerPage}
                      onPageChange={setCurrentPage}
                      onItemsPerPageChange={(newItemsPerPage) => {
                        setItemsPerPage(newItemsPerPage);
                        setCurrentPage(1); // Reset to first page when changing items per page
                      }}
                    />
                  )}
                </>
              );
            })()}
          </div>
        </div>
          </>
        )}
      </div>
    </div>
  );
};

export default Progress;
