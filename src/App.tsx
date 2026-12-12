import React, { useState, useEffect } from 'react';
import { TravelProvider, useTravel } from './context/TravelContext';
import { Navbar } from './components/layout/Navbar';
import { Footer } from './components/layout/Footer';
import { HomePage } from './components/home/HomePage';
import { ExploreDestinations } from './components/destinations/ExploreDestinations';
import { UserDashboard } from './components/dashboard/UserDashboard';
import { ItineraryEditor } from './components/itinerary/ItineraryEditor';
import { NewTripWizard } from './components/trips/NewTripWizard';
import { AboutPage } from './components/pages/AboutPage';
import { HelpPage } from './components/pages/HelpPage';
import { LegalPage } from './components/pages/LegalPage';
import { SettingsPage } from './components/pages/SettingsPage';
import { SharedItineraryView } from './components/itinerary/SharedItineraryView';
import { parseShareIdFromUrl } from './lib/trip-logic';
import { SharedItineraryRecord } from './types/travel';

function AppContent() {
  const { trips, createTrip, userProfile } = useTravel();

  const [currentView, setCurrentView] = useState<string>('home');
  const [selectedTripId, setSelectedTripId] = useState<string | null>(trips[0]?.id || null);
  const [activeShareId, setActiveShareId] = useState<string | null>(() =>
    parseShareIdFromUrl(window.location.pathname, window.location.search)
  );
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);

  useEffect(() => {
    const handleQuotaExceeded = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handleQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', handleQuotaExceeded);
  }, []);

  // Prefilled parameters for NewTripWizard
  const [wizardPrefill, setWizardPrefill] = useState<{
    destination: string;
    startDate: string;
    endDate: string;
    travelers: number;
  }>({
    destination: 'Kyoto, Japan',
    startDate: '2026-11-12',
    endDate: '2026-11-16',
    travelers: 2,
  });

  // Check URL query parameters (e.g. ?view=explore, ?share=shr_..., or browser navigation)
  useEffect(() => {
    const syncFromUrl = () => {
      const shareId = parseShareIdFromUrl(window.location.pathname, window.location.search);
      if (shareId) {
        setActiveShareId(shareId);
        return;
      }
      setActiveShareId(null);
      const params = new URLSearchParams(window.location.search);
      const viewParam = params.get('view');
      if (viewParam) {
        setCurrentView(viewParam);
      }
    };

    syncFromUrl();
    window.addEventListener('popstate', syncFromUrl);
    return () => window.removeEventListener('popstate', syncFromUrl);
  }, []);

  const handleOpenSharePreview = (shareId: string) => {
    const nextUrl = `${window.location.pathname.startsWith('/shared/') ? '/' : window.location.pathname}?share=${encodeURIComponent(shareId)}`;
    window.history.pushState({}, '', nextUrl);
    setActiveShareId(shareId);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleExitSharedView = () => {
    window.history.pushState({}, '', '/');
    setActiveShareId(null);
    setCurrentView('dashboard');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleCloneSharedTrip = (snapshot: SharedItineraryRecord['tripSnapshot']): string => {
    const created = createTrip({
      userId: userProfile.id,
      title: `${snapshot.title} (Shared Copy)`,
      origin: snapshot.origin,
      destination: snapshot.destination,
      startDate: snapshot.startDate,
      endDate: snapshot.endDate,
      travelers: snapshot.travelers,
      budgetAmount: snapshot.budgetAmount || 0,
      currency: snapshot.currency,
      travelStyle: snapshot.travelStyle || 'balanced',
      interests: ['culture'],
      transportPreferences: ['private_car', 'walking'],
      accommodationPreferences: 'boutique hotel',
      dietaryPreference: snapshot.dietaryPreference || 'veg_nonveg',
      customPrompt: snapshot.customPrompt,
      status: 'upcoming',
      coverImageUrl: snapshot.coverImageUrl,
      routeOptions: snapshot.routeOptions,
      itinerary: snapshot.itinerary,
      expenses: snapshot.expenses || [],
      members: [],
    });
    return created.id;
  };

  const handleStartPlanningWith = (data: {
    destination: string;
    startDate: string;
    endDate: string;
    travelers: number;
  }) => {
    setWizardPrefill(data);
    setCurrentView('new-trip');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenTrip = (tripId: string) => {
    setSelectedTripId(tripId);
    setCurrentView('itinerary');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handlePlanTripToDest = (destName: string) => {
    setWizardPrefill(prev => ({ ...prev, destination: destName }));
    setCurrentView('new-trip');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen bg-[#0c120f] text-[#f4efe6] flex flex-col justify-between selection:bg-[#2e5d4b] selection:text-white">
      {mapsQuotaExceeded && (
        <div
          role="alert"
          className="sticky top-0 z-50 bg-amber-500/95 text-[#1a1302] px-4 py-2 text-xs font-medium flex flex-wrap items-center justify-between gap-2 border-b border-amber-600 shadow-md"
        >
          <span>
            Google Maps quota limit reached. Some map tiles or routes may not load until you configure your own API key.{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-bold"
            >
              Learn how to resolve quota errors
            </a>
          </span>
          <button
            type="button"
            onClick={() => setMapsQuotaExceeded(false)}
            className="px-2 py-0.5 rounded bg-black/15 hover:bg-black/25 text-[11px] font-bold cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Top Navigation */}
      <Navbar
        currentView={activeShareId ? 'shared' : currentView}
        onNavigate={view => {
          if (activeShareId) {
            window.history.pushState({}, '', '/');
            setActiveShareId(null);
          }
          setCurrentView(view);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onOpenNewTrip={() => {
          if (activeShareId) {
            window.history.pushState({}, '', '/');
            setActiveShareId(null);
          }
          setCurrentView('new-trip');
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
      />

      {/* Main App Content Viewport */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6">
        {activeShareId ? (
          <SharedItineraryView
            shareId={activeShareId}
            onExitShared={handleExitSharedView}
            onSaveCopyToMyTrips={handleCloneSharedTrip}
          />
        ) : (
          <>
        {currentView === 'home' && (
          <HomePage
            onStartPlanningWith={handleStartPlanningWith}
            onNavigateTo={view => {
              setCurrentView(view);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          />
        )}

        {currentView === 'explore' && (
          <ExploreDestinations
            onPlanTripTo={handlePlanTripToDest}
          />
        )}

        {currentView === 'dashboard' && (
          <UserDashboard
            onOpenTrip={handleOpenTrip}
            onCreateNewTrip={() => setCurrentView('new-trip')}
            onExploreDestinations={() => setCurrentView('explore')}
          />
        )}

        {currentView === 'itinerary' && (
          <ItineraryEditor
            tripId={selectedTripId || trips[0]?.id || ''}
            onBack={() => setCurrentView('dashboard')}
            onOpenSharePreview={handleOpenSharePreview}
          />
        )}

        {currentView === 'new-trip' && (
          <NewTripWizard
            initialDestination={wizardPrefill.destination}
            initialStartDate={wizardPrefill.startDate}
            initialEndDate={wizardPrefill.endDate}
            initialTravelers={wizardPrefill.travelers}
            onSuccess={newTripId => {
              setSelectedTripId(newTripId);
              setCurrentView('itinerary');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onCancel={() => setCurrentView('home')}
          />
        )}

        {currentView === 'about' && (
          <AboutPage onStartPlanning={() => setCurrentView('new-trip')} />
        )}

        {currentView === 'help' && <HelpPage />}

        {currentView === 'legal' && <LegalPage />}

        {currentView === 'settings' && <SettingsPage />}
          </>
        )}
      </main>

      {/* Footer */}
      <Footer
        onNavigate={view => {
          setCurrentView(view);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
      />
    </div>
  );
}

export default function App() {
  return (
    <TravelProvider>
      <AppContent />
    </TravelProvider>
  );
}
