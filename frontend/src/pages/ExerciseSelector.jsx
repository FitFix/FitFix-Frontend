import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { API_BASE_URL } from '../config';

export default function ExerciseSelector() {
  const navigate = useNavigate();
  const [exercises, setExercises] = useState([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');

  useEffect(() => {
    const fetchExercises = async () => {
      try {
        const token = localStorage.getItem('token');
        const res = await fetch(`${API_BASE_URL}/api/ai/exercises`, {
          headers: { 'Authorization': `Bearer ${token}` }
        });
        if (res.ok) {
          const data = await res.json();
          setExercises(data);
        }
      } catch (err) {
        console.error('Failed to fetch exercises:', err);
      } finally {
        setLoading(false);
      }
    };
    fetchExercises();
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center text-accent text-lg font-bold">
        Loading Exercises...
      </div>
    );
  }

  const q = query.trim().toLowerCase();
  const shown = q
    ? exercises.filter((e) => `${e.name} ${e.description}`.toLowerCase().includes(q))
    : exercises;
  const exerciseElements = shown.map((exercise) => {
    const id = exercise.id;
    
    const jointElements = exercise.targetJoints.map((joint) => (
      <span key={joint} className="px-2 py-1 bg-[#242424] rounded-md text-xs text-gray-300">
        {joint}
      </span>
    ));
    
    return (
      <div 
        key={id} 
        onClick={() => navigate(`/workout/${id}`)}
        className="bg-[#1a1a1a] rounded-2xl p-6 border border-gray-800 hover:border-accent cursor-pointer transition-all hover:shadow-[0_0_15px_rgba(0,229,255,0.2)] group"
      >
        <h3 className="text-xl font-bold mb-2 group-hover:text-accent transition-colors">
          {exercise.name}
          {exercise.type === 'hold' && <span className="ml-2 align-middle text-[10px] font-bold uppercase tracking-wider text-gray-400 border border-gray-700 rounded px-1.5 py-0.5">timed hold</span>}
        </h3>
        <p className="text-gray-400 text-sm mb-4">{exercise.description}</p>
        <div className="flex flex-wrap gap-2">
          {jointElements}
        </div>
      </div>
    );
  });

  return (
    <div className="py-10 px-4 md:px-8 max-w-6xl mx-auto w-full">
      <header className="mb-8 flex items-center justify-between">
        <h1 className="text-3xl font-bold tracking-tight">Select Workout</h1>
        <div className="flex items-center gap-4">
          <button onClick={() => navigate('/dashboard')} className="text-gray-400 hover:text-white">Dashboard</button>
        </div>
      </header>

      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={`Search ${exercises.length} exercises — row, press, plank…`}
        aria-label="Search exercises"
        className="w-full mb-6 px-4 py-3 rounded-xl bg-[#1a1a1a] border border-gray-800 focus:border-accent outline-none text-sm"
      />
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {exerciseElements}
      </div>
      {shown.length === 0 && <p className="text-gray-500 text-sm">No exercise matches “{query}”.</p>}
    </div>
  );
}
