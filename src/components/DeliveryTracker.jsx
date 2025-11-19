import React, { useState, useEffect } from 'react';
import { MapPin, Navigation, Plus, Trash2, Check, X, List, RefreshCw } from 'lucide-react';

export default function DeliveryTracker() {
  const [routes, setRoutes] = useState([]);
  const [currentRoute, setCurrentRoute] = useState(null);
  const [locations, setLocations] = useState([]);
  const [newLocation, setNewLocation] = useState({ address: '', notes: '' });
  const [view, setView] = useState('routes');
  const [userLocation, setUserLocation] = useState(null);
  const [loading, setLoading] = useState(false);
  const [geocoding, setGeocoding] = useState(false);

  useEffect(() => {
    loadRoutes();
    if (typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          setUserLocation({
            lat: position.coords.latitude,
            lng: position.coords.longitude
          });
        },
        (error) => console.log('Location access denied')
      );
    }
  }, []);

  const safeStorage = () => {
    if (typeof window === 'undefined' || !window.storage) return null;
    const s = window.storage;
    if (!s || typeof s.list !== 'function' || typeof s.get !== 'function' || typeof s.set !== 'function' || typeof s.delete !== 'function') return null;
    return s;
  };

  const loadRoutes = async () => {
    setLoading(true);
    const s = safeStorage();
    if (!s) {
      console.log('Storage not available');
      setRoutes([]);
      setLoading(false);
      return;
    }

    try {
      const result = await s.list('route:', true);
      if (result && Array.isArray(result.keys)) {
        const routeData = await Promise.all(
          result.keys.map(async (key) => {
            try {
              const data = await s.get(key, true);
              return data && data.value ? JSON.parse(data.value) : null;
            } catch (e) {
              console.warn('Failed to parse route', key, e);
              return null;
            }
          })
        );
        setRoutes(routeData.filter(r => r !== null));
      } else {
        setRoutes([]);
      }
    } catch (error) {
      console.log('No saved routes yet', error);
      setRoutes([]);
    }
    setLoading(false);
  };

  const createNewRoute = async () => {
    const routeName = prompt('Enter route name:');
    if (!routeName) return;

    const newRoute = {
      id: `route:${Date.now()}`,
      name: routeName,
      created: new Date().toISOString(),
      locations: []
    };

    const s = safeStorage();
    if (!s) {
      alert('Storage not available in this environment');
      return;
    }

    try {
      await s.set(newRoute.id, JSON.stringify(newRoute), true);
      setRoutes(prev => [...prev, newRoute]);
      setCurrentRoute(newRoute);
      setLocations([]);
      setView('map');
    } catch (error) {
      alert('Failed to create route. Please try again.');
    }
  };

  const selectRoute = async (route) => {
    setCurrentRoute(route);
    setLocations(route.locations || []);
    setView('map');
  };

  // Helper: Haversine formula returning a number in miles
  const calculateDistance = (lat1, lon1, lat2, lon2) => {
    const R = 3959; // Earth radius in miles
    const toRad = (deg) => (deg * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
              Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
              Math.sin(dLon / 2) * Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c; // number (miles)
  };

  const addLocation = async () => {
    if (!newLocation.address) {
      alert('Please enter an address');
      return;
    }

    const s = safeStorage();
    if (!s || !currentRoute) {
      alert('Storage or route not available');
      return;
    }

    setGeocoding(true);

    const geocodeUrl = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(newLocation.address)}`;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);

    try {
      const response = await fetch(geocodeUrl, {
        signal: controller.signal,
        headers: { 'User-Agent': 'LetterDeliveryTracker/1.0 (contact: you@example.com)' }
      });
      clearTimeout(timeout);

      if (!response.ok) {
        throw new Error('Geocoding service error');
      }

      const data = await response.json();
      if (!Array.isArray(data) || data.length === 0) {
        alert('Address not found. Please try a different address.');
        setGeocoding(false);
        return;
      }

      const location = {
        id: `${Date.now()}`,
        address: newLocation.address,
        notes: newLocation.notes,
        lat: parseFloat(data[0].lat),
        lng: parseFloat(data[0].lon),
        completed: false,
        addedAt: new Date().toISOString()
      };

      const updatedLocations = [...locations, location];
      setLocations(updatedLocations);

      const updatedRoute = { ...currentRoute, locations: updatedLocations };
      await s.set(currentRoute.id, JSON.stringify(updatedRoute), true);
      setCurrentRoute(updatedRoute);
      setNewLocation({ address: '', notes: '' });
    } catch (error) {
      if (error.name === 'AbortError') {
        alert('Geocoding request timed out. Try again.');
      } else {
        console.error('Error adding location', error);
        alert('Error adding location. Please check the address and try again.');
      }
    } finally {
      clearTimeout(timeout);
      setGeocoding(false);
    }
  };

  const removeLocation = async (id) => {
    const s = safeStorage();
    if (!s || !currentRoute) {
      alert('Storage or route not available');
      return;
    }
    const updatedLocations = locations.filter(loc => loc.id !== id);
    setLocations(updatedLocations);

    const updatedRoute = { ...currentRoute, locations: updatedLocations };
    try {
      await s.set(currentRoute.id, JSON.stringify(updatedRoute), true);
      setCurrentRoute(updatedRoute);
    } catch (e) {
      console.warn('Failed to update route after removing location', e);
    }
  };

  const toggleComplete = async (id) => {
    const s = safeStorage();
    if (!s || !currentRoute) {
      alert('Storage or route not available');
      return;
    }

    const updatedLocations = locations.map(loc =>
      loc.id === id ? { ...loc, completed: !loc.completed } : loc
    );
    setLocations(updatedLocations);

    const updatedRoute = { ...currentRoute, locations: updatedLocations };
    try {
      await s.set(currentRoute.id, JSON.stringify(updatedRoute), true);
      setCurrentRoute(updatedRoute);
    } catch (e) {
      console.warn('Failed to update completion status', e);
    }
  };

  const deleteRoute = async (routeId) => {
    if (!confirm('Delete this route?')) return;

    const s = safeStorage();
    if (!s) {
      alert('Storage not available');
      return;
    }

    try {
      await s.delete(routeId, true);
      setRoutes(prev => prev.filter(r => r.id !== routeId));
      if (currentRoute && currentRoute.id === routeId) {
        setCurrentRoute(null);
        setLocations([]);
        setView('routes');
      }
    } catch (error) {
      alert('Failed to delete route');
    }
  };

  const openNavigation = (location) => {
    const url = `https://www.google.com/maps/dir/?api=1&destination=${location.lat},${location.lng}`;
    if (typeof window !== 'undefined') window.open(url, '_blank');
  };

  const getTotalDistance = () => {
    if (locations.length < 2) return 0;
    let total = 0;
    for (let i = 0; i < locations.length - 1; i++) {
      total += calculateDistance(
        locations[i].lat, locations[i].lng,
        locations[i + 1].lat, locations[i + 1].lng
      );
    }
    return total; // number
  };

  if (view === 'routes') {
    return (
      <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 p-4">
        <div className="max-w-2xl mx-auto">
          <div className="bg-white rounded-lg shadow-lg p-6 mb-4">
            <div className="flex items-center justify-between mb-2">
              <h1 className="text-3xl font-bold text-indigo-600">Letter Delivery Tracker</h1>
              <button
                onClick={loadRoutes}
                disabled={loading}
                className="text-indigo-600 hover:text-indigo-800 disabled:opacity-50"
                title="Refresh routes"
              >
                <RefreshCw size={24} className={loading ? 'animate-spin' : ''} />
              </button>
            </div>
            <p className="text-gray-600">Manage your delivery routes</p>
            <div className="mt-3 bg-green-50 border border-green-200 rounded-lg p-3">
              <p className="text-sm text-green-800">
                ✓ Cloud Sync Enabled - Access from any device!
              </p>
            </div>
          </div>

          <button
            onClick={createNewRoute}
            className="w-full bg-indigo-600 text-white py-4 rounded-lg font-semibold mb-4 flex items-center justify-center gap-2 hover:bg-indigo-700 transition"
          >
            <Plus size={24} />
            Create New Route
          </button>

          <div className="space-y-3">
            {loading ? (
              <div className="bg-white rounded-lg p-8 text-center text-gray-500">
                <RefreshCw size={48} className="mx-auto mb-3 text-indigo-400 animate-spin" />
                <p>Loading routes...</p>
              </div>
            ) : routes.length === 0 ? (
              <div className="bg-white rounded-lg p-8 text-center text-gray-500">
                <MapPin size={48} className="mx-auto mb-3 text-gray-300" />
                <p>No routes yet. Create your first delivery route!</p>
              </div>
            ) : (
              routes.map(route => (
                <div key={route.id} className="bg-white rounded-lg shadow p-4">
                  <div className="flex items-center justify-between mb-2">
                    <h3 className="font-semibold text-lg">{route.name}</h3>
                    <button
                      onClick={() => deleteRoute(route.id)}
                      className="text-red-500 hover:text-red-700"
                    >
                      <Trash2 size={20} />
                    </button>
                  </div>
                  <p className="text-sm text-gray-600 mb-3">
                    {route.locations?.length || 0} stops
                    {route.locations?.length > 0 && ` • ${route.locations.filter(l => l.completed).length} completed`}
                  </p>
                  <button
                    onClick={() => selectRoute(route)}
                    className="w-full bg-indigo-100 text-indigo-700 py-2 rounded font-medium hover:bg-indigo-200 transition"
                  >
                    Open Route
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 pb-20">
      <div className="bg-white shadow-md p-4 sticky top-0 z-10">
        <div className="max-w-2xl mx-auto flex items-center justify-between">
          <button
            onClick={() => setView('routes')}
            className="text-indigo-600 font-semibold flex items-center gap-2"
          >
            <List size={20} />
            All Routes
          </button>
          <h2 className="font-bold text-lg">{currentRoute?.name}</h2>
          <div className="w-20"></div>
        </div>
      </div>

      <div className="max-w-2xl mx-auto p-4 space-y-4">
        <div className="bg-white rounded-lg shadow-lg p-4">
          <h3 className="font-semibold text-lg mb-3 flex items-center gap-2">
            <Plus size={20} className="text-indigo-600" />
            Add Delivery Stop
          </h3>
          <input
            type="text"
            placeholder="Enter address"
            value={newLocation.address}
            onChange={(e) => setNewLocation({ ...newLocation, address: e.target.value })}
            onKeyDown={(e) => e.key === 'Enter' && addLocation()}
            className="w-full p-3 border rounded-lg mb-2"
          />
          <input
            type="text"
            placeholder="Notes (optional)"
            value={newLocation.notes}
            onChange={(e) => setNewLocation({ ...newLocation, notes: e.target.value })}
            onKeyDown={(e) => e.key === 'Enter' && addLocation()}
            className="w-full p-3 border rounded-lg mb-3"
          />
          <button
            onClick={addLocation}
            disabled={geocoding}
            className={`w-full ${geocoding ? 'bg-indigo-300' : 'bg-indigo-600 hover:bg-indigo-700'} text-white py-3 rounded-lg font-semibold transition`}>
            {geocoding ? 'Adding...' : 'Add Stop'}
          </button>
        </div>

        {locations.length > 0 && (
          <div className="bg-white rounded-lg shadow-lg p-4">
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-semibold text-lg">Route Summary</h3>
              <span className="text-indigo-600 font-bold">{getTotalDistance().toFixed(2)} miles</span>
            </div>
            <div className="text-sm text-gray-600">
              {locations.length} stops • {locations.filter(l => l.completed).length} completed
            </div>
          </div>
        )}

        <div className="space-y-3">
          {locations.map((location, index) => (
            <div key={location.id} className={`bg-white rounded-lg shadow p-4 ${location.completed ? 'opacity-60' : ''}`}> 
              <div className="flex items-start justify-between mb-2">
                <div className="flex items-start gap-3 flex-1">
                  <div className="bg-indigo-100 text-indigo-700 rounded-full w-8 h-8 flex items-center justify-center font-bold flex-shrink-0">
                    {index + 1}
                  </div>
                  <div className="flex-1">
                    <p className={`font-semibold ${location.completed ? 'line-through' : ''}`}>{location.address}</p>
                    {location.notes && (
                      <p className="text-sm text-gray-600 mt-1"> {location.notes}</p>
                    )}
                    {index > 0 && (
                      <p className="text-xs text-indigo-600 mt-1">
                        {calculateDistance(
                          locations[index - 1].lat,
                          locations[index - 1].lng,
                          location.lat,
                          location.lng
                        ).toFixed(2)} miles from previous
                      </p>
                    )}
                    {index === 0 && userLocation && (
                      <p className="text-xs text-indigo-600 mt-1">
                        {calculateDistance(
                          userLocation.lat,
                          userLocation.lng,
                          location.lat,
                          location.lng
                        ).toFixed(2)} miles from you
                      </p>
                    )}
                  </div>
                </div>
                <button
                  onClick={() => removeLocation(location.id)}
                  className="text-red-500 hover:text-red-700 ml-2"
                >
                  <Trash2 size={20} />
                </button>
              </div>
              <div className="flex gap-2 mt-3">
                <button
                  onClick={() => toggleComplete(location.id)}
                  className={`flex-1 py-2 rounded font-medium transition ${
                    location.completed
                      ? 'bg-gray-200 text-gray-700'
                      : 'bg-green-100 text-green-700 hover:bg-green-200'
                  }`
                >
                  {location.completed ? (
                    <span className="flex items-center justify-center gap-2">
                      <X size={18} />
                      Undo
                    </span>
                  ) : (
                    <span className="flex items-center justify-center gap-2">
                      <Check size={18} />
                      Complete
                    </span>
                  )}
                </button>
                <button
                  onClick={() => openNavigation(location)}
                  className="flex-1 bg-indigo-600 text-white py-2 rounded font-medium hover:bg-indigo-700 transition flex items-center justify-center gap-2"
                >
                  <Navigation size={18} />
                  Navigate
                </button>
              </div>
            </div>
          ))}
        </div>

        {locations.length === 0 && (
          <div className="bg-white rounded-lg p-8 text-center text-gray-500">
            <MapPin size={48} className="mx-auto mb-3 text-gray-300" />
            <p>Add your first delivery stop above!</p>
          </div>
        )}
      </div>
    </div>
  );
}