// app/layout/AppShell.jsx
// The logged-in layout: sidebar (role-filtered tabs, collapse, switch role, logout) + one TabPane per feature page.
import { useState } from 'react';
import { SidebarItem } from './SidebarItem';
import { Users, HeartPulse, Stethoscope, ClipboardCheck, BedDouble, FlaskConical, Pill, Settings, LogOut, Activity } from 'lucide-react';
import SyncStatusIndicator from '../../components/SyncStatusIndicator';
import { TabPane } from './TabPane';
import { ReceptionPage, ReceptionSidebarBadge, receptionHeaderTitle } from '../../features/reception';
import { NursingPage, IpdNursingPage } from '../../features/nursing';
import { DoctorPage, DischargeWizard, DoctorDeptSelect } from '../../features/doctor';
import { IpdPage } from '../../features/ipd';
import { LabPage, LabSidebarBadge, LabRefreshButton } from '../../features/lab';
import { ReviewPage } from '../../features/billing';
import { PharmacyPage, PharmacySidebarBadge, PharmacyRefreshButton, PharmacyAlertBell } from '../../features/pharmacy';
import { IcuAlertBanner } from '../../features/icu';
import { SettingsPage } from '../../features/settings';
import { useAuth, useWorkspace } from '../../providers';

export function AppShell({ handleLogout, switchRole }) {
  const { currentRole } = useAuth();
  const { activeTab, setActiveTab, receptionSubTab } = useWorkspace();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const isLabUser = currentRole?.role === 'lab';
  const isPharmacyUser = currentRole?.role === 'pharmacy';
  const isWardUser = currentRole?.role === 'ipd_ward';
  const isDoctorUser = currentRole?.role === 'doctor';
  const minimalSidebar = isLabUser || isPharmacyUser || isWardUser; // lab / pharmacy logins: only their tab + Logout
  const onLabDesk = activeTab === 'lab';
  const onPharmacy = activeTab === 'pharmacy';
  const onWardDesk = activeTab === 'ipd_nurse';
  const onDoctorDesk = activeTab === 'doctor';

  return (
    <div className="flex h-screen bg-gray-100 font-sans">
      {/* Sidebar */}
      <div
        className={`${sidebarCollapsed ? 'w-14' : 'w-42'} bg-[#1e2330] flex flex-col justify-between text-white flex-shrink-0 shadow-lg z-10 md:flex transition-all duration-200`}
      >
        <div className="p-3 flex items-center gap-2 border-b border-slate-700">
          <button
            onClick={() => setSidebarCollapsed((prev) => !prev)}
            className="w-8 h-8 flex flex-col items-center justify-center gap-1 rounded hover:bg-slate-700 shrink-0"
            title={sidebarCollapsed ? 'Expand menu' : 'Collapse menu'}
          >
            <span className="w-4 h-0.5 bg-white rounded"></span>
            <span className="w-4 h-0.5 bg-white rounded"></span>
            <span className="w-4 h-0.5 bg-white rounded"></span>
          </button>
          {!sidebarCollapsed && (
            <div>
              <h1 className="font-bold text-lg leading-tight">MedFlow AI</h1>
              <p className="text-xs text-slate-400"> AI Hospital Made by dr.PR</p>
            </div>
          )}
        </div>

        <div className="flex-1 py-4 space-y-1">
          {currentRole?.tabs?.includes('reception') && (
            <SidebarItem
              activeTab={activeTab}
              collapsed={sidebarCollapsed}
              onSelect={setActiveTab}
              step="1"
              icon={Users}
              label="Reception"
              id="reception"
              badge={<ReceptionSidebarBadge />}
            />
          )}
          {currentRole?.tabs?.includes('nursing') && (
            <SidebarItem
              activeTab={activeTab}
              collapsed={sidebarCollapsed}
              onSelect={setActiveTab}
              step="2"
              icon={HeartPulse}
              label="Nursing Station"
              id="nursing"
            />
          )}
          {currentRole?.tabs?.includes('doctor') && (
            <SidebarItem
              activeTab={activeTab}
              collapsed={sidebarCollapsed}
              onSelect={setActiveTab}
              step="3"
              icon={Stethoscope}
              label={isDoctorUser ? 'OPD' : 'MO Consultation'}
              id="doctor"
            />
          )}
          {currentRole?.tabs?.includes('ipd') && (
            <SidebarItem
              activeTab={activeTab}
              collapsed={sidebarCollapsed}
              onSelect={setActiveTab}
              step="3a"
              icon={BedDouble}
              label={isDoctorUser ? 'IPD' : 'IPD Doctor'}
              id="ipd"
            />
          )}
          {currentRole?.tabs?.includes('review') && (
            <SidebarItem
              activeTab={activeTab}
              collapsed={sidebarCollapsed}
              onSelect={setActiveTab}
              step="3b"
              icon={ClipboardCheck}
              label={isDoctorUser ? 'Review / MO Final Review' : 'MO Final Review'}
              id="review"
            />
          )}
          {currentRole?.tabs?.includes('ipd_nurse') && (
            <SidebarItem
              activeTab={activeTab}
              collapsed={sidebarCollapsed}
              onSelect={setActiveTab}
              step="3c"
              icon={HeartPulse}
              label="IPD Nursing"
              id="ipd_nurse"
            />
          )}

          {currentRole?.tabs?.includes('lab') && (
            <SidebarItem
              activeTab={activeTab}
              collapsed={sidebarCollapsed}
              onSelect={setActiveTab}
              step="4"
              icon={FlaskConical}
              label="Laboratory"
              id="lab"
              badge={<LabSidebarBadge />}
            />
          )}
          {currentRole?.tabs?.includes('pharmacy') && (
            <SidebarItem
              activeTab={activeTab}
              collapsed={sidebarCollapsed}
              onSelect={setActiveTab}
              step="5"
              icon={Pill}
              label="Pharmacy"
              id="pharmacy"
              badge={<PharmacySidebarBadge />}
            />
          )}
          {currentRole?.tabs?.includes('settings') && (
            <SidebarItem
              activeTab={activeTab}
              collapsed={sidebarCollapsed}
              onSelect={setActiveTab}
              step="6"
              icon={Settings}
              label="Settings"
              id="settings"
            />
          )}
        </div>
        <div className="p-2 border-t border-slate-700 mt-auto">
          {!sidebarCollapsed && !minimalSidebar && (
            <div className="text-xs text-slate-400 mb-2 px-2">
              Logged in as: <span className="font-semibold text-white">{currentRole?.userName || currentRole?.fullName}</span>
            </div>
          )}
          <button
            onClick={handleLogout}
            title="Logout"
            className="w-full bg-red-600 text-white text-sm py-2 rounded-lg font-semibold flex items-center justify-center gap-1"
          >
            <LogOut size={14} />
            {!sidebarCollapsed && 'Logout'}
          </button>
          {!isWardUser && (
            <button
              onClick={switchRole}
              title="Switch Role"
              className="w-full mt-2 bg-slate-700 text-white text-sm py-2 rounded-lg font-semibold"
            >
              {!sidebarCollapsed ? 'Switch Role' : '⇄'}
            </button>
          )}
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <header className="h-14 bg-white border-b flex items-center justify-between px-4 md:px-6 shadow-sm z-10">
          <div className="flex items-center">
            {/* Mobile menu button */}
            <Activity className="text-blue-600 w-5 h-5 mr-3 md:hidden" />
            <h2
              className={`font-semibold text-gray-800 flex items-center tracking-wide text-xs md:text-sm ${onDoctorDesk || activeTab === 'reception' ? 'normal-case md:text-base' : 'uppercase'}`}
            >
              {activeTab === 'reception' && receptionHeaderTitle(currentRole, receptionSubTab)}
              {activeTab === 'nursing' && 'Nursing Station - Vitals & Triage'}
              {activeTab === 'doctor' && "Doctor's Desk"}
              {activeTab === 'ipd' && 'IPD Doctor — Advice, Rx & Procedures'}
              {activeTab === 'ipd_nurse' && 'IPD NURSING – VITALS & MEDICATION'}
              {activeTab === 'lab' && 'Laboratory Desk'}
              {activeTab === 'review' && 'Final Review Section'}
              {activeTab === 'pharmacy' && 'Pharmacy'}
            </h2>
            {onDoctorDesk && <DoctorDeptSelect />}
          </div>
          <div className="flex items-center gap-3">
            <SyncStatusIndicator facilityId={currentRole?.hospitalId} />
            {onLabDesk && <LabRefreshButton />}
            {onPharmacy && <PharmacyRefreshButton />}
            {onPharmacy && <PharmacyAlertBell />}
            {onWardDesk ? (
              <>
                <span className="text-xs md:text-sm font-semibold px-2.5 py-1 rounded-full bg-red-50 text-red-700 border border-red-200" data-testid="ward-badge">
                  {currentRole?.ward || 'All wards'} • {new Date().toLocaleDateString('en-GB')}
                </span>
                <button onClick={switchRole} title="Switch Role" className="text-xs font-semibold px-2.5 py-1 rounded-lg border bg-white text-gray-700 hover:bg-gray-50">
                  Switch Role
                </button>
                <button onClick={handleLogout} title="Logout" className="flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-lg border border-red-300 text-red-600 bg-white hover:bg-red-50">
                  <LogOut size={13} /> Logout
                </button>
              </>
            ) : onLabDesk ? (
              <>
                <div className="text-xs md:text-sm text-gray-800 hidden sm:block">{new Date().toLocaleDateString('en-GB')}</div>
                <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-indigo-100 text-indigo-700 border border-indigo-200">Lab</span>
                <button
                  onClick={handleLogout}
                  title="Logout"
                  className="flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-lg border border-red-300 text-red-600 bg-white hover:bg-red-50"
                >
                  <LogOut size={13} /> Logout
                </button>
              </>
            ) : (
              <div className="text-xs md:text-sm text-gray-800 hidden sm:block">
                {onPharmacy
                  ? `Pharmacy • ${currentRole?.userName || '-'} • ${new Date().toLocaleDateString('en-GB')}`
                  : `👤 ${currentRole?.userName || '-'} • ${new Date().toLocaleDateString('en-GB')}`}
              </div>
            )}
          </div>
        </header>

        <main className="flex-1 overflow-auto p-4 md:p-6 bg-[#f8fafc]">
          <IcuAlertBanner />

          {/* --- RECEPTION TAB --- */}
          <TabPane id="reception" activeTab={activeTab}>
            <ReceptionPage activeTab={activeTab} />
          </TabPane>

          {/* --- NURSING STATION TAB --- */}
          <TabPane id="nursing" activeTab={activeTab}>
            <NursingPage activeTab={activeTab} />
          </TabPane>

          {/* --- DOCTOR CONSULTATION TAB --- */}
          <TabPane id="doctor" activeTab={activeTab}>
            <DoctorPage />
          </TabPane>

          <TabPane id="ipd" activeTab={activeTab}>
            <IpdPage />
          </TabPane>

          {/* --- IPD NURSE TAB --- */}
          <TabPane id="ipd_nurse" activeTab={activeTab}>
            <IpdNursingPage activeTab={activeTab} />
          </TabPane>

          {/* --- ADMISSION REQUEST MODAL (Doctor -> Admission Desk) --- */}

          {/* --- WARD SELECTION MODAL (Admission Desk assigns the ward) --- */}

          {/* --- DISCHARGE MODAL --- */}

          <DischargeWizard />

          {/* --- LAB TAB (Real) --- */}

          {/* --- LAB TAB (Real) --- */}

          <TabPane id="lab" activeTab={activeTab}>
            <LabPage activeTab={activeTab} />
          </TabPane>

          {/* --- MO FINAL REVIEW TAB --- */}
          <TabPane id="review" activeTab={activeTab}>
            <ReviewPage activeTab={activeTab} />
          </TabPane>

          {/* --- PHARMACY TAB --- */}
          <TabPane id="pharmacy" activeTab={activeTab}>
            <PharmacyPage />
          </TabPane>
          <TabPane id="settings" activeTab={activeTab}>
            <SettingsPage />
          </TabPane>
        </main>
      </div>
    </div>
  );
}
