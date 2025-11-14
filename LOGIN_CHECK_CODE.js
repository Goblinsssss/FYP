// Add this to Subscription.jsx - run this in useEffect to check login status

useEffect(() => {
  // Check if user is logged in
  const checkLoginStatus = () => {
    const token = localStorage.getItem('token');
    const user = localStorage.getItem('user');
    
    console.log('=== LOGIN STATUS CHECK ===');
    console.log('Token exists:', !!token);
    console.log('User exists:', !!user);
    
    if (token) {
      console.log('✓ User is logged in');
      console.log('Token length:', token.length);
      console.log('Token prefix:', token.substring(0, 30) + '...');
    } else {
      console.log('❌ User is NOT logged in');
      console.log('→ Redirect to login or show login prompt');
    }
    
    if (user) {
      try {
        const userData = JSON.parse(user);
        console.log('User data:', userData);
      } catch (e) {
        console.error('Failed to parse user data:', e);
      }
    }
  };
  
  checkLoginStatus();
}, []);
