import { useState } from 'react';
import SignUpPage from './pages/SignUpPage';
import SetupPage from './pages/SetupPage';
import TasksPage from './pages/TasksPage';
import Dashboard from './pages/Dashboard';

export default function App() {
  const [screen, setScreen]     = useState('signup');   
  const [mode, setMode]         = useState('register'); 
  const [username, setUsername] = useState('');
  const [color, setColor]       = useState('');
  const [sequence, setSequence] = useState([]);
  const [user, setUser]         = useState(null);

  
  function handleSignUpNext({ mode: m, username: u, color: c }) {
    setMode(m);
    setUsername(u);
    setColor(c);
   
    setScreen(m === 'register' ? 'setup' : 'tasks');
  }

  return (
    <>
      {screen === 'signup' && (
        <SignUpPage
          onNext={handleSignUpNext}
        />
      )}

      {screen === 'setup' && (
        <SetupPage
          username={username}
          onConfirm={(seq) => { setSequence(seq); setScreen('tasks'); }}
          onBack={() => setScreen('signup')}
        />
      )}

      {screen === 'tasks' && (
        <TasksPage
          mode={mode}
          username={username}
          color={color}
          sequence={sequence}
          onSuccess={(userData) => { setUser(userData); setScreen('dashboard'); }}
          onFail={() => setScreen('signup')}
        />
      )}

      {screen === 'dashboard' && (
        <Dashboard
          user={user}
          onLogout={() => {
            localStorage.removeItem('crewmart_token');
            setUser(null);
            setScreen('signup');
          }}
        />
      )}
    </>
  );
}