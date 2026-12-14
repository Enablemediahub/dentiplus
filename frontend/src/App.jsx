import React, { useEffect, useMemo, useState } from 'react';
import { api, TOKEN_KEY } from './lib/api';
import {
  createFallbackWorkspace,
  HERO_COPY,
  NAVIGATION,
  normalizeRole,
  ROLE_LABELS,
} from './lib/portal';
import { SessionRestore } from './components/SessionRestore';
import { LoginScreen } from './components/LoginScreen';
import { Sidebar } from './components/Sidebar';
import { HeaderHero } from './components/HeaderHero';
import { StatGrid } from './components/StatGrid';
import { DataTable } from './components/DataTable';
import { FormPanel } from './components/FormPanel';
import { FooterBar } from './components/FooterBar';
import { ReceptionistDashboard } from './components/ReceptionistDashboard';
import { SettingsPanel } from './components/SettingsPanel';
import { ReceptionAppointmentsPage } from './components/ReceptionAppointmentsPage';
import { ReceptionWalkinPage } from './components/ReceptionWalkinPage';
import { ReceptionAssignPatientPage } from './components/ReceptionAssignPatientPage';
import { printThermalReceipt, ReceptionPaymentsPage } from './components/ReceptionPaymentsPage';
import { ReceptionProcedureBillsPage } from './components/ReceptionProcedureBillsPage';
import { ReceptionPatientDatabasePage } from './components/ReceptionPatientDatabasePage';
import { ReceptionCustomerServicePage } from './components/ReceptionCustomerServicePage';
import { ReceptionInsurancePage } from './components/ReceptionInsurancePage';
import { ReceptionExpensesPage } from './components/ReceptionExpensesPage';
import { ReceptionStorePage } from './components/ReceptionStorePage';
import { PastReceiptsPage } from './components/PastReceiptsPage';
import { ProcedureChargePage } from './components/ProcedureChargePage';
import { DentistDashboard } from './components/DentistDashboard';
import { DentistPatientsPage } from './components/DentistPatientsPage';
import { AdminAppointmentsPage } from './components/AdminAppointmentsPage';
import { AdminStaffPage } from './components/AdminStaffPage';
import { AdminDatabasePage } from './components/AdminDatabasePage';
import { AdminDashboard } from './components/AdminDashboard';
import { AdminStoreMonitorPage } from './components/AdminStoreMonitorPage';
import { AdminProcedureChargesPage } from './components/AdminProcedureChargesPage';
import { AdminDeletionAuditPage } from './components/AdminDeletionAuditPage';
import { PatientAssignmentReportsPage } from './components/PatientAssignmentReportsPage';
import { EndOfDayReportPreview } from './components/EndOfDayReportPreview';

const THEME_KEY = 'edental-theme';
const ADMIN_BRANCH_FILTER_KEY = 'dentiplus-admin-dashboard-branch';
const SESSION_IDLE_TIMEOUT_MS = 30 * 60 * 1000;

function getSessionToken() {
  if (typeof window === 'undefined') {
    return '';
  }

  localStorage.removeItem(TOKEN_KEY);
  return sessionStorage.getItem(TOKEN_KEY) ?? '';
}

function storeSessionToken(token) {
  sessionStorage.setItem(TOKEN_KEY, token);
  localStorage.removeItem(TOKEN_KEY);
}

function clearSessionToken() {
  sessionStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(TOKEN_KEY);
}

function getInitialViewFromHash() {
  const hashValue = String(window.location.hash || '').replace(/^#\/?/, '').trim();
  if (hashValue === 'procedures') {
    return 'procedure-charge';
  }
  if (hashValue === 'prescriptions') {
    return 'prescription-history';
  }

  return hashValue || 'dashboard';
}

function useDentiplusPortal() {
  const [bootState, setBootState] = useState('restoring');
  const [token, setToken] = useState(() => getSessionToken());
  const [loginError, setLoginError] = useState('');
  const [loginLoading, setLoginLoading] = useState(false);
  const [portalData, setPortalData] = useState(null);
  const [assignmentsData, setAssignmentsData] = useState(null);
  const [procedureChargesData, setProcedureChargesData] = useState(null);
  const [publicBranding, setPublicBranding] = useState(null);
  const [settingsSaving, setSettingsSaving] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [currentView, setCurrentView] = useState(() => getInitialViewFromHash());
  const [adminDashboardBranch, setAdminDashboardBranch] = useState(() => localStorage.getItem(ADMIN_BRANCH_FILTER_KEY) ?? '');

  async function loadPortalBundle(activeToken, existingSession = null, dashboardBranch = '') {
    const session = existingSession ?? await api.session(activeToken);
    const role = normalizeRole(
      session?.user?.staff_role ?? session?.user?.role,
    );

    if (role === 'admin') {
      const [dashboard, settings, appointments, patients, billing, messages, expenses, insurance, store, staff, staffDirectory, assignments, procedureCharges, activityLog] = await Promise.all([
        api.dashboard(activeToken, dashboardBranch),
        api.settings(activeToken),
        api.appointments(activeToken, dashboardBranch),
        api.patients(activeToken, dashboardBranch),
        api.billing(activeToken, dashboardBranch),
        api.messages(activeToken),
        api.expenses(activeToken, dashboardBranch),
        api.insurance(activeToken, dashboardBranch),
        api.store(activeToken, dashboardBranch),
        api.staff(activeToken, dashboardBranch),
        api.staff(activeToken),
        api.assignments(activeToken, dashboardBranch),
        api.procedureCharges(activeToken),
        api.activityLog(activeToken, dashboardBranch),
      ]);

      return {
        role,
        session,
        portalData: {
          session,
          settings,
          pricing: settings?.pricing ?? null,
          dashboard,
          appointments,
          patients,
          billing,
          messages,
          customerService: null,
          expenses,
          insurance,
          store,
          staff,
          staffDirectory,
          activityLog,
        },
        assignments,
        procedureCharges,
      };
    }

    if (role === 'receptionist') {
      const [dashboard, appointments, patients, billing, messages, customerService, expenses, insurance, store, assignments, pricing] = await Promise.all([
        api.dashboard(activeToken),
        api.appointments(activeToken),
        api.patients(activeToken),
        api.billing(activeToken),
        api.messages(activeToken),
        api.customerService(activeToken),
        api.expenses(activeToken),
        api.insurance(activeToken),
        api.store(activeToken),
        api.assignments(activeToken),
        api.pricing(activeToken),
      ]);

      return {
        role,
        session,
        portalData: {
          session,
          settings: null,
          pricing: pricing?.pricing ?? null,
          dashboard,
          appointments,
          patients,
          billing,
          messages,
          customerService,
          expenses,
          insurance,
          store,
          staff: null,
        },
        assignments,
        procedureCharges: null,
      };
    }

    if (role === 'dentist') {
      const [dashboard, appointments, patients, billing, messages, assignments, procedureCharges] = await Promise.all([
        api.dashboard(activeToken),
        api.appointments(activeToken),
        api.patients(activeToken),
        api.billing(activeToken),
        api.messages(activeToken),
        api.assignments(activeToken),
        api.procedureCharges(activeToken),
      ]);

      return {
        role,
        session,
        portalData: {
          session,
          settings: null,
          dashboard,
          appointments,
          patients,
          billing,
          messages,
          customerService: null,
          expenses: null,
          insurance: null,
          store: null,
          staff: null,
        },
        assignments,
        procedureCharges,
      };
    }

    const [dashboard, billing, messages, expenses, insurance] = await Promise.all([
      api.dashboard(activeToken),
      api.billing(activeToken),
      api.messages(activeToken),
      api.expenses(activeToken),
      api.insurance(activeToken),
    ]);

    return {
      role,
      session,
      portalData: {
        session,
        settings: null,
        dashboard,
        appointments: null,
        patients: null,
        billing,
        messages,
        customerService: null,
        expenses,
        insurance,
        store: null,
        staff: null,
      },
      assignments: null,
      procedureCharges: null,
    };
  }

  useEffect(() => {
    function handleHashChange() {
      const nextView = getInitialViewFromHash();
      setCurrentView((current) => (current === nextView ? current : nextView));
    }

    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  useEffect(() => {
    const nextHash = `#/${currentView}`;
    if (window.location.hash !== nextHash) {
      window.location.hash = nextHash;
    }
  }, [currentView]);

  useEffect(() => {
    if (bootState !== 'ready' || !token) {
      return undefined;
    }

    const role = normalizeRole(
      portalData?.session?.user?.staff_role ?? portalData?.session?.user?.role,
    );
    if (role !== 'dentist') {
      return undefined;
    }

    const intervalId = window.setInterval(() => {
      refreshDentistWorkspace(token).catch(() => {});
    }, 15000);

    return () => window.clearInterval(intervalId);
  }, [bootState, token, portalData?.session?.user?.role, portalData?.session?.user?.staff_role]);

  useEffect(() => {
    let active = true;

    async function restore() {
      try {
        const settings = await api.settings();
        if (active) {
          setPublicBranding(settings?.branding ?? null);
        }
      } catch (error) {
        if (active) {
          setPublicBranding(null);
        }
      }

      if (!token) {
        if (active) {
          setBootState('guest');
        }
        return;
      }

      try {
        const session = await api.session(token);
        const bundle = await loadPortalBundle(token, session, adminDashboardBranch);

        if (!active) {
          return;
        }

        setPortalData(bundle.portalData);
        setAssignmentsData(bundle.assignments);
        setProcedureChargesData(bundle.procedureCharges);
        setCurrentView(getInitialViewFromHash());
        setBootState('ready');
      } catch (error) {
        clearSessionToken();
        if (active) {
          setLoginError(
            error instanceof Error
              ? error.message
              : 'Unable to load your workspace. Please sign in again.',
          );
          setPortalData(null);
          setAssignmentsData(null);
          setProcedureChargesData(null);
          setToken('');
          setBootState('guest');
        }
      }
    }

    restore();

    return () => {
      active = false;
    };
  }, [token]);

  async function refreshReceptionWorkspace(activeToken = token) {
    if (!activeToken) {
      return;
    }

    const [dashboard, appointments, patients, assignments, billing, customerService, expenses, insurance, store] = await Promise.all([
      api.dashboard(activeToken),
      api.appointments(activeToken),
      api.patients(activeToken),
      api.assignments(activeToken),
      api.billing(activeToken),
      api.customerService(activeToken),
      api.expenses(activeToken),
      api.insurance(activeToken),
      api.store(activeToken),
    ]);

    setAssignmentsData(assignments);

    setPortalData((current) => (
      current
        ? {
            ...current,
            dashboard,
            appointments,
            patients,
            billing,
            customerService,
            expenses,
            insurance,
            store,
          }
        : current
    ));
  }

  async function refreshDentistWorkspace(activeToken = token) {
    if (!activeToken) {
      return;
    }

    const [dashboard, appointments, patients, assignments, billing, messages, procedureCharges] = await Promise.all([
      api.dashboard(activeToken),
      api.appointments(activeToken),
      api.patients(activeToken),
      api.assignments(activeToken),
      api.billing(activeToken),
      api.messages(activeToken),
      api.procedureCharges(activeToken),
    ]);

    setAssignmentsData(assignments);
    setProcedureChargesData(procedureCharges);

    setPortalData((current) => (
      current
        ? {
            ...current,
            dashboard,
            appointments,
            patients,
            billing,
            messages,
          }
        : current
    ));
  }

  async function refreshAdminWorkspace(activeToken = token, dashboardBranch = adminDashboardBranch) {
    if (!activeToken) {
      return;
    }

    const bundle = await loadPortalBundle(activeToken, null, dashboardBranch);

    setAssignmentsData(bundle.assignments);
    setProcedureChargesData(bundle.procedureCharges);
    setPortalData((current) => (current ? { ...current, ...bundle.portalData } : current));
  }

  async function handleLogin(credentials) {
    setLoginLoading(true);
    setLoginError('');

    try {
      const response = await api.login(credentials);
      storeSessionToken(response.token);
      setToken(response.token);
      setBootState('restoring');
    } catch (error) {
      setLoginError(error.message);
    } finally {
      setLoginLoading(false);
    }
  }

  async function handleLogout() {
    try {
      if (token) {
        await api.logout(token);
      }
    } catch (error) {
      // We still clear local state even if the server session is already gone.
    } finally {
      clearSessionToken();
      setPortalData(null);
      setAssignmentsData(null);
      setProcedureChargesData(null);
      setToken('');
      setBootState('guest');
      setMobileOpen(false);
    }
  }

  useEffect(() => {
    if (bootState !== 'ready' || !token) {
      return undefined;
    }

    let timeoutId = 0;
    const expireForInactivity = () => {
      setLoginError('You were signed out after inactivity. Please sign in again.');
      handleLogout();
    };
    const resetTimer = () => {
      window.clearTimeout(timeoutId);
      timeoutId = window.setTimeout(expireForInactivity, SESSION_IDLE_TIMEOUT_MS);
    };
    const handleActivity = () => {
      if (document.visibilityState === 'hidden') {
        return;
      }

      resetTimer();
    };
    const events = ['click', 'keydown', 'mousemove', 'scroll', 'touchstart', 'visibilitychange'];

    resetTimer();
    events.forEach((eventName) => window.addEventListener(eventName, handleActivity));

    return () => {
      window.clearTimeout(timeoutId);
      events.forEach((eventName) => window.removeEventListener(eventName, handleActivity));
    };
  }, [bootState, token]);

  async function handleSaveSettings(values) {
    if (!token) {
      throw new Error('Sign in again before updating settings.');
    }

    const payload = new FormData();
    payload.append('clinic_name', values.clinicName);
    payload.append('address', values.address);
    payload.append('phone', values.phone);
    payload.append('email', values.email);

    if (values.loginWallpaper instanceof File) {
      payload.append('login_wallpaper', values.loginWallpaper);
    }

    if (values.heroImage instanceof File) {
      payload.append('hero_image', values.heroImage);
    }

    if (values.sidebarLogo instanceof File) {
      payload.append('sidebar_logo', values.sidebarLogo);
    }

    setSettingsSaving(true);

    try {
      const response = await api.updateSettings(token, payload);
      setPublicBranding(response?.branding ?? null);
      setPortalData((current) => (
        current
          ? {
              ...current,
              settings: {
                ...(current.settings ?? {}),
                branding: response?.branding ?? null,
                branches: response?.branches ?? current?.settings?.branches ?? [],
              },
            }
          : current
      ));
    } finally {
      setSettingsSaving(false);
    }
  }

  async function handleSavePricing(values) {
    if (!token) {
      throw new Error('Sign in again before updating fee pricing.');
    }

    const response = await api.updatePricing(token, values);
    setPortalData((current) => (
      current
        ? {
            ...current,
            pricing: response?.pricing ?? current.pricing,
            settings: {
              ...(current.settings ?? {}),
              pricing: response?.pricing ?? current.settings?.pricing,
            },
          }
        : current
    ));

    return response?.pricing;
  }

  async function handleCreateBranch(values) {
    if (!token) {
      throw new Error('Sign in again before adding a branch.');
    }

    const response = await api.createBranch(token, values);
    await refreshAdminWorkspace(token);

    return response;
  }

  async function handleCreateAppointment(values) {
    if (!token) {
      throw new Error('Sign in again before booking an appointment.');
    }

    const response = await api.createAppointment(token, values);
    await refreshReceptionWorkspace(token);

    return response;
  }

  async function handleRegisterPatient(values) {
    if (!token) {
      throw new Error('Sign in again before registering a patient.');
    }

    const response = await api.createPatient(token, values);
    try {
      await refreshReceptionWorkspace(token);
    } catch (error) {
      const item = response?.item;
      if (item) {
        setPortalData((current) => {
          if (!current) {
            return current;
          }

          const currentPatients = current.patients ?? {};
          const items = (currentPatients.items ?? []).filter((patient) => patient.id !== item.id);
          const walkinItems = (currentPatients.walkinItems ?? []).filter((patient) => patient.id !== item.id);

          return {
            ...current,
            patients: {
              ...currentPatients,
              items: [item, ...items],
              walkinItems: [item, ...walkinItems],
            },
          };
        });
      }

      const refreshError = error instanceof Error ? error.message : 'An unexpected refresh error occurred.';
      return {
        ...response,
        refreshWarning: `The patient and payment were saved, but the register could not refresh. Reload the page to see the new record. ${refreshError}`,
      };
    }

    return response;
  }

  async function handleAssignPatient(values) {
    if (!token) {
      throw new Error('Sign in again before assigning a patient.');
    }

    const response = await api.createAssignment(token, values);
    try {
      await refreshReceptionWorkspace(token);
    } catch (error) {
      const refreshError = error instanceof Error ? error.message : 'An unexpected refresh error occurred.';
      return {
        ...response,
        refreshWarning: `The assignment was saved, but the queue could not refresh. Reload the page to see the updated record. ${refreshError}`,
      };
    }

    return response;
  }

  async function handleCompleteAssignment(values) {
    if (!token) {
      throw new Error('Sign in again before updating an assignment.');
    }

    const response = await api.completeAssignment(token, values);
    await refreshReceptionWorkspace(token);

    return response;
  }

  async function handleCancelAssignment(values) {
    if (!token) {
      throw new Error('Sign in again before cancelling an assignment.');
    }

    const response = await api.cancelAssignment(token, values);
    try {
      await refreshReceptionWorkspace(token);
    } catch (error) {
      const refreshError = error instanceof Error ? error.message : 'An unexpected refresh error occurred.';
      return {
        ...response,
        refreshWarning: `The patient was removed from the waiting list, but the queue could not refresh. Reload the page to see the updated record. ${refreshError}`,
      };
    }

    return response;
  }

  async function handleCreateProcedureCharge(values) {
    if (!token) {
      throw new Error('Sign in again before saving procedure charges.');
    }

    const response = await api.createProcedureCharge(token, values);
    await refreshDentistWorkspace(token);

    return response;
  }

  async function handleUpdateProcedureChargeBilling(values) {
    if (!token) {
      throw new Error('Sign in again before updating procedure charges.');
    }

    const response = await api.updateProcedureChargeBilling(token, values);
    await refreshDentistWorkspace(token);

    return response;
  }

  async function handleDeleteProcedureChargeBilling(values) {
    if (!token) {
      throw new Error('Sign in again before deleting procedure charges.');
    }

    const response = await api.deleteProcedureChargeBilling(token, values);
    await refreshDentistWorkspace(token);

    return response;
  }

  async function handleCreateProcedureCatalog(values) {
    if (!token) {
      throw new Error('Sign in again before adding a procedure.');
    }

    const response = await api.createProcedureCatalog(token, values);
    await refreshAdminWorkspace(token);

    return response;
  }

  async function handleUpdateProcedureCatalog(values) {
    if (!token) {
      throw new Error('Sign in again before updating a procedure.');
    }

    const response = await api.updateProcedureCatalog(token, values);
    await refreshAdminWorkspace(token);

    return response;
  }

  async function handleDeleteProcedureCatalog(values) {
    if (!token) {
      throw new Error('Sign in again before deleting a procedure.');
    }

    const response = await api.deleteProcedureCatalog(token, values);
    await refreshAdminWorkspace(token);

    return response;
  }

  async function handleCreateBillingPayment(values) {
    if (!token) {
      throw new Error('Sign in again before saving a payment.');
    }

    const response = await api.createBillingPayment(token, values);
    await refreshReceptionWorkspace(token);

    return response;
  }

  async function handleCreateFrontdeskBill(values) {
    if (!token) {
      throw new Error('Sign in again before creating a frontdesk bill.');
    }

    const response = await api.createFrontdeskBill(token, values);
    await refreshReceptionWorkspace(token);

    return response;
  }

  async function handleCreateOrthodonticBill(values) {
    if (!token) {
      throw new Error('Sign in again before creating an orthodontic tracker bill.');
    }

    const response = await api.createOrthodonticBill(token, values);
    await refreshReceptionWorkspace(token);

    return response;
  }

  async function handleDeleteBilling(values) {
    if (!token) {
      throw new Error('Sign in again before deleting a billing entry.');
    }

    const response = await api.deleteBilling(token, values);
    await refreshReceptionWorkspace(token);

    return response;
  }

  async function handleLoadReceipt(receiptNumber) {
    if (!token) {
      throw new Error('Sign in again before loading a receipt.');
    }

    return api.receipt(token, receiptNumber);
  }

  async function submitAndPrintReceipt(submit, values) {
    const shouldPrint = Number(values?.payment_amount ?? 0) > 0;
    const popup = shouldPrint ? window.open('', '_blank', 'width=420,height=720') : null;
    if (popup) {
      popup.document.write('<!doctype html><title>Preparing receipt</title><p>Preparing receipt...</p>');
      popup.document.close();
    }

    let response;
    try {
      response = await submit(values);
    } catch (error) {
      if (popup && !popup.closed) {
        popup.close();
      }
      throw error;
    }

    const receiptNumber = response?.bill?.receiptNumber;
    if (!receiptNumber) {
      if (popup && !popup.closed) {
        popup.close();
      }
      return response;
    }

    if (!popup) {
      return {
        ...response,
        receiptWarning: 'Payment was recorded, but the browser blocked the automatic receipt popup. Allow pop-ups to print it, or reprint it from Past Receipts.',
      };
    }

    try {
      const receipt = await handleLoadReceipt(receiptNumber);
      if (!printThermalReceipt(receipt, 2, popup)) {
        throw new Error('The receipt print window is no longer available.');
      }
    } catch (error) {
      if (!popup.closed) {
        popup.close();
      }
      const detail = error instanceof Error ? ` ${error.message}` : '';
      return {
        ...response,
        receiptWarning: `Payment was recorded, but the receipt could not be printed automatically.${detail}`,
      };
    }

    return response;
  }

  async function handleLoadMedicalRecords(patientId) {
    if (!token) {
      throw new Error('Sign in again before loading medical records.');
    }

    return api.medicalRecords(token, patientId);
  }

  async function handleLoadPrescriptions(patientId) {
    if (!token) {
      throw new Error('Sign in again before loading prescription history.');
    }

    return api.prescriptions(token, patientId);
  }

  async function handleCreateMedicalRecord(values) {
    if (!token) {
      throw new Error('Sign in again before saving a medical record.');
    }

    const response = await api.createMedicalRecord(token, values);
    await refreshDentistWorkspace(token);

    return response;
  }

  async function handleUpdateMedicalRecord(values) {
    if (!token) {
      throw new Error('Sign in again before updating a medical record.');
    }

    const response = await api.updateMedicalRecord(token, values);
    await refreshDentistWorkspace(token);

    return response;
  }

  async function handleCreatePrescription(values) {
    if (!token) {
      throw new Error('Sign in again before saving a prescription.');
    }

    const response = await api.createPrescription(token, values);
    await refreshDentistWorkspace(token);

    return response;
  }

  async function handleUpdatePrescription(values) {
    if (!token) {
      throw new Error('Sign in again before updating a prescription.');
    }

    const response = await api.updatePrescription(token, values);
    await refreshDentistWorkspace(token);

    return response;
  }

  async function handleUpdatePatient(values) {
    if (!token) {
      throw new Error('Sign in again before updating a patient record.');
    }

    const response = await api.updatePatient(token, values);
    await refreshReceptionWorkspace(token);

    return response;
  }

  async function handleDeletePatient(values) {
    if (!token) {
      throw new Error('Sign in again before deleting a patient record.');
    }

    const response = await api.deletePatient(token, values);
    await refreshReceptionWorkspace(token);

    return response;
  }

  async function handleCreateCustomerTemplate(values) {
    if (!token) {
      throw new Error('Sign in again before saving a template.');
    }

    const response = await api.createCustomerTemplate(token, values);
    await refreshReceptionWorkspace(token);

    return response;
  }

  async function handleUpdateCustomerTemplate(values) {
    if (!token) {
      throw new Error('Sign in again before updating a template.');
    }

    const response = await api.updateCustomerTemplate(token, values);
    await refreshReceptionWorkspace(token);

    return response;
  }

  async function handleDeleteCustomerTemplate(values) {
    if (!token) {
      throw new Error('Sign in again before deleting a template.');
    }

    const response = await api.deleteCustomerTemplate(token, values);
    await refreshReceptionWorkspace(token);

    return response;
  }

  async function handleSendCustomerSms(values) {
    if (!token) {
      throw new Error('Sign in again before sending SMS.');
    }

    const response = await api.sendCustomerSms(token, values);
    setPortalData((current) => ({
      ...current,
      customerService: { ...current?.customerService, smsLogs: response.smsLogs, followUps: response.followUps },
    }));

    return response;
  }

  async function handleUpdateFollowUp(values) {
    if (!token) {
      throw new Error('Sign in again before updating follow-up.');
    }

    const response = await api.updateFollowUp(token, values);
    await refreshReceptionWorkspace(token);

    return response;
  }

  async function handleUpdateInsurance(values) {
    if (!token) {
      throw new Error('Sign in again before updating insurance.');
    }

    const response = await api.updateInsurance(token, values);
    await refreshReceptionWorkspace(token);

    return response;
  }

  async function handleCreateInsuranceName(values) {
    if (!token) {
      throw new Error('Sign in again before adding an insurance name.');
    }

    const response = await api.createInsuranceCatalog(token, values);
    await refreshReceptionWorkspace(token);

    return response;
  }

  async function handleUpdateInsuranceName(values) {
    if (!token) {
      throw new Error('Sign in again before updating an insurance name.');
    }

    const response = await api.updateInsuranceCatalog(token, values);
    await refreshReceptionWorkspace(token);

    return response;
  }

  async function handleDeleteInsuranceName(values) {
    if (!token) {
      throw new Error('Sign in again before deleting an insurance name.');
    }

    const response = await api.deleteInsuranceCatalog(token, values);
    await refreshReceptionWorkspace(token);

    return response;
  }

  async function handleDeleteInsurance(values) {
    if (!token) {
      throw new Error('Sign in again before deleting insurance.');
    }

    const response = await api.deleteInsurance(token, values);
    await refreshReceptionWorkspace(token);

    return response;
  }

  async function handleCreateExpense(values) {
    if (!token) {
      throw new Error('Sign in again before recording an expense.');
    }

    const response = await api.createExpense(token, values);
    await refreshReceptionWorkspace(token);

    return response;
  }

  async function handleUpdateExpense(values) {
    if (!token) {
      throw new Error('Sign in again before updating an expense.');
    }

    const response = await api.updateExpense(token, values);
    await refreshReceptionWorkspace(token);

    return response;
  }

  async function handleDeleteExpense(values) {
    if (!token) {
      throw new Error('Sign in again before deleting an expense.');
    }

    const response = await api.deleteExpense(token, values);
    await refreshReceptionWorkspace(token);

    return response;
  }

  async function refreshStoreWorkspace(activeToken = token) {
    const currentRole = normalizeRole(
      portalData?.session?.user?.staff_role ?? portalData?.session?.user?.role,
    );

    if (currentRole === 'admin') {
      await refreshAdminWorkspace(activeToken);
      return;
    }

    if (currentRole === 'receptionist') {
      await refreshReceptionWorkspace(activeToken);
      return;
    }

    await refreshReceptionWorkspace(activeToken);
  }

  async function handleCreateStoreItem(values) {
    if (!token) {
      throw new Error('Sign in again before adding a store item.');
    }

    const response = await api.createStoreItem(token, values);
    await refreshStoreWorkspace(token);

    return response;
  }

  async function handleUpdateStoreItem(values) {
    if (!token) {
      throw new Error('Sign in again before updating a store item.');
    }

    const response = await api.updateStoreItem(token, values);
    await refreshStoreWorkspace(token);

    return response;
  }

  async function handleDeleteStoreItem(values) {
    if (!token) {
      throw new Error('Sign in again before deleting a store item.');
    }

    const response = await api.deleteStoreItem(token, values);
    await refreshStoreWorkspace(token);

    return response;
  }

  async function handleProcessStoreSale(values) {
    if (!token) {
      throw new Error('Sign in again before processing a store sale.');
    }

    const response = await api.processStoreSale(token, values);
    await refreshStoreWorkspace(token);

    return response;
  }

  async function handleLoadEndOfDayReport(date, receptionistId = '') {
    if (!token) {
      throw new Error('Sign in again before opening the daily report.');
    }
    const report = await api.endOfDayReport(token, date, receptionistId);
    const role = normalizeRole(
      portalData?.session?.user?.staff_role ?? portalData?.session?.user?.role,
    );
    if (role !== 'receptionist') {
      return report;
    }

    const expenses = (portalData?.expenses?.items ?? [])
      .filter((expense) => expense.expenseDate === date);
    return {
      ...report,
      expenses,
      expenseTotal: expenses.reduce((total, expense) => total + Number(expense.amount ?? 0), 0),
    };
  }

  async function handleCreateStaff(values) {
    if (!token) {
      throw new Error('Sign in again before creating a staff account.');
    }

    const response = await api.createStaff(token, values);
    await refreshAdminWorkspace(token);

    return response;
  }

  async function handleUpdateStaff(values) {
    if (!token) {
      throw new Error('Sign in again before updating a staff account.');
    }

    const response = await api.updateStaff(token, values);
    await refreshAdminWorkspace(token);

    return response;
  }

  async function handleDeleteStaff(values) {
    if (!token) {
      throw new Error('Sign in again before deleting a staff account.');
    }

    const response = await api.deleteStaff(token, values);
    await refreshAdminWorkspace(token);

    return response;
  }

  async function handleResetStaffPassword(values) {
    if (!token) {
      throw new Error('Sign in again before resetting a staff password.');
    }

    const response = await api.resetStaffPassword(token, values);
    await refreshAdminWorkspace(token);

    return response;
  }

  async function handleLoadDatabaseMeta(params = {}) {
    if (!token) {
      throw new Error('Sign in again before opening the database workspace.');
    }

    return api.databaseMeta(token, params);
  }

  async function handleLoadDatabaseTable(params = {}) {
    if (!token) {
      throw new Error('Sign in again before loading table data.');
    }

    return api.databaseTable(token, params);
  }

  async function handleLoadDatabaseRow(params = {}) {
    if (!token) {
      throw new Error('Sign in again before loading a database row.');
    }

    return api.databaseRow(token, params);
  }

  async function handleLoadDatabaseDuplicates(params = {}) {
    if (!token) {
      throw new Error('Sign in again before checking duplicates.');
    }

    return api.databaseDuplicates(token, params);
  }

  async function handleUpdateDatabaseRow(values) {
    if (!token) {
      throw new Error('Sign in again before updating a database row.');
    }

    return api.updateDatabaseRow(token, values);
  }

  async function handleDeleteDatabaseRow(values) {
    if (!token) {
      throw new Error('Sign in again before deleting a database row.');
    }

    return api.deleteDatabaseRow(token, values);
  }

  async function handleAdminDashboardBranchChange(nextBranch) {
    const normalizedBranch = String(nextBranch ?? '').trim();
    setAdminDashboardBranch(normalizedBranch);
    localStorage.setItem(ADMIN_BRANCH_FILTER_KEY, normalizedBranch);

    if (token) {
      await refreshAdminWorkspace(token, normalizedBranch);
    }
  }

  return {
    bootState,
    loginError,
    loginLoading,
    portalData,
    assignmentsData,
    procedureChargesData,
    publicBranding,
    settingsSaving,
    mobileOpen,
    currentView,
    adminDashboardBranch,
    setCurrentView,
    setMobileOpen,
    handleLogin,
    handleLogout,
    handleCreateAppointment,
    handleRegisterPatient,
    handleSavePricing,
    handleAssignPatient,
    handleCompleteAssignment,
    handleCancelAssignment,
    handleCreateProcedureCharge,
    handleCreateProcedureCatalog,
    handleUpdateProcedureCatalog,
    handleDeleteProcedureCatalog,
    handleCreateBillingPayment,
    handleCreateFrontdeskBill,
    handleCreateOrthodonticBill,
    handleDeleteBilling,
    handleLoadMedicalRecords,
    handleLoadPrescriptions,
    handleLoadReceipt,
    submitAndPrintReceipt,
    handleCreateMedicalRecord,
    handleUpdateMedicalRecord,
    handleCreatePrescription,
    handleUpdatePrescription,
    handleUpdatePatient,
    handleDeletePatient,
    handleCreateCustomerTemplate,
    handleUpdateCustomerTemplate,
    handleDeleteCustomerTemplate,
    handleSendCustomerSms,
    handleUpdateFollowUp,
    handleUpdateInsurance,
    handleCreateInsuranceName,
    handleUpdateInsuranceName,
    handleDeleteInsuranceName,
    handleDeleteInsurance,
    handleCreateExpense,
    handleUpdateExpense,
    handleDeleteExpense,
    handleCreateStaff,
    handleUpdateStaff,
    handleDeleteStaff,
    handleResetStaffPassword,
    handleLoadDatabaseMeta,
    handleLoadDatabaseTable,
    handleLoadDatabaseRow,
    handleLoadDatabaseDuplicates,
    handleUpdateDatabaseRow,
    handleDeleteDatabaseRow,
    handleAdminDashboardBranchChange,
    handleCreateStoreItem,
    handleUpdateStoreItem,
    handleDeleteStoreItem,
    handleProcessStoreSale,
    handleLoadEndOfDayReport,
    handleSaveSettings,
    handleCreateBranch,
  };
}

function AppWorkspace({
  portalData,
  currentView,
  setCurrentView,
  mobileOpen,
  setMobileOpen,
  onLogout,
  onCreateAppointment,
  onRegisterPatient,
  onAssignPatient,
  onCompleteAssignment,
  onCancelAssignment,
  onCreateProcedureCharge,
  onUpdateProcedureChargeBilling,
  onDeleteProcedureChargeBilling,
  onRefreshProcedureCharges,
  onCreateProcedureCatalog,
  onUpdateProcedureCatalog,
  onDeleteProcedureCatalog,
  onCreateBillingPayment,
  onCreateFrontdeskBill,
  onCreateOrthodonticBill,
  onDeleteBilling,
  onLoadMedicalRecords,
  onLoadPrescriptions,
  onLoadReceipt,
  submitAndPrintReceipt,
  onUpdatePatient,
  onDeletePatient,
  onCreateCustomerTemplate,
  onUpdateCustomerTemplate,
  onDeleteCustomerTemplate,
  onSendCustomerSms,
  onUpdateFollowUp,
  onUpdateInsurance,
  onCreateInsuranceName,
  onUpdateInsuranceName,
  onDeleteInsuranceName,
  onDeleteInsurance,
  onCreateExpense,
  onUpdateExpense,
  onDeleteExpense,
  onCreateStaff,
  onUpdateStaff,
  onDeleteStaff,
  onResetStaffPassword,
  onLoadDatabaseMeta,
  onLoadDatabaseTable,
  onLoadDatabaseRow,
  onLoadDatabaseDuplicates,
  onUpdateDatabaseRow,
  onDeleteDatabaseRow,
  onCreateStoreItem,
  onUpdateStoreItem,
  onDeleteStoreItem,
  onProcessStoreSale,
  onCreateMedicalRecord,
  onUpdateMedicalRecord,
  onCreatePrescription,
  onUpdatePrescription,
  onCreateBranch,
  branding,
  onSaveSettings,
  onSavePricing,
  settingsSaving,
  theme,
  setTheme,
  adminDashboardBranch,
  onChangeAdminDashboardBranch,
  assignmentsData,
  procedureChargesData,
  onLoadDailyReport,
}) {
  const [dailyReportPreview, setDailyReportPreview] = useState(null);
  const role = normalizeRole(
    portalData?.session?.user?.staff_role ?? portalData?.session?.user?.role,
  );
  const navSections = NAVIGATION[role] ?? NAVIGATION.admin;
  const user = {
    name: portalData?.session?.user?.name ?? 'Clinic user',
    roleLabel: ROLE_LABELS[role],
    branch: portalData?.session?.user?.branch ?? branding?.clinicName ?? '',
    profileImage: portalData?.session?.user?.profile_image ?? null,
  };
  const hero = HERO_COPY[role] ?? HERO_COPY.admin;
  const currentPage = navSections
    .flatMap((section) => section.items ?? [])
    .find((item) => item.id === currentView);
  const currentPageLabel = currentPage?.navLabel ?? currentPage?.label ?? 'Dashboard';
  const dailyReportReceptionists = (portalData?.staffDirectory?.items ?? [])
    .filter((person) => String(person.role ?? '').trim().toLowerCase() === 'receptionist')
    .map((person) => ({ id: person.id, name: person.name }));

  async function openDailyReportPreview(date, receptionistId) {
    const report = await onLoadDailyReport(date, receptionistId);
    setDailyReportPreview(report);
  }

  useEffect(() => {
    const clinicName = branding?.clinicName || 'Dentiplus';
    document.title = `${currentPageLabel} | ${clinicName}`;
  }, [branding?.clinicName, currentPageLabel]);

  const fallbackWorkspace = useMemo(() => createFallbackWorkspace(role), [role]);
  const widgets = portalData?.dashboard?.widgets?.length
    ? portalData.dashboard.widgets
    : fallbackWorkspace.widgets;

  const appointmentsRows = portalData?.appointments?.items?.length
    ? portalData.appointments.items
    : fallbackWorkspace.tables.appointments;
  const patientsRows = portalData?.patients?.items?.length
    ? portalData.patients.items
    : fallbackWorkspace.tables.patients;
  const billingRows = portalData?.billing?.items?.length
    ? portalData.billing.items
    : fallbackWorkspace.tables.billing;
  const messageRows = portalData?.messages?.items?.length
    ? portalData.messages.items
    : fallbackWorkspace.tables.messages;
  const staffRows = portalData?.staff?.items?.length
    ? portalData.staff.items
    : fallbackWorkspace.tables.staff;
  const reminderRows = fallbackWorkspace.tables.reminders ?? [];
  const expenseRows = fallbackWorkspace.tables.expenses ?? [];
  const storeRows = fallbackWorkspace.tables.store ?? [];

  const panels = {
    dashboard:
      role === 'receptionist' ? (
        <ReceptionistDashboard
          appointmentsRows={appointmentsRows}
          billingRows={billingRows}
          dashboard={portalData?.dashboard}
          expenseRows={expenseRows}
          messageRows={messageRows}
          onNavigate={setCurrentView}
          patientsRows={patientsRows}
        />
      ) : role === 'dentist' ? (
        <DentistDashboard
          appointments={portalData?.appointments}
          assignments={assignmentsData}
          dashboard={portalData?.dashboard}
          procedureCharges={procedureChargesData}
        />
      ) : role === 'admin' ? (
        <AdminDashboard
          appointmentsRows={appointmentsRows}
          billingRows={billingRows}
          dashboard={portalData?.dashboard}
          onNavigate={setCurrentView}
          patientsRows={patientsRows}
          staffRows={staffRows}
        />
      ) : (
        <>
          <StatGrid items={widgets} />
          <div className="workspace-grid workspace-grid--wide">
            <DataTable
              title="Appointments in motion"
              columns={[
                { key: 'patient', label: 'Patient' },
                { key: 'procedure', label: 'Procedure' },
                { key: 'clinician', label: 'Clinician' },
                { key: 'time', label: 'Time' },
                { key: 'status', label: 'Status' },
              ]}
              rows={appointmentsRows}
              actionLabel="Open schedule"
            />
            <DataTable
              title="Patient intake snapshot"
              columns={[
                { key: 'folder', label: 'Folder' },
                { key: 'patient', label: 'Patient' },
                { key: 'phone', label: 'Phone' },
                { key: 'visitReason', label: 'Visit reason' },
                { key: 'status', label: 'Status' },
              ]}
              rows={patientsRows}
              actionLabel="Open patient desk"
            />
          </div>
        </>
      ),
    appointments: (
      role === 'admin' ? (
        <AdminAppointmentsPage
          appointments={portalData?.appointments}
          onCreateAppointment={onCreateAppointment}
          patients={portalData?.patients}
        />
      ) : role === 'receptionist' ? (
        <ReceptionAppointmentsPage
          appointments={portalData?.appointments}
          onCreateAppointment={onCreateAppointment}
          patients={portalData?.patients}
        />
      ) : (
        <AdminAppointmentsPage
          appointments={portalData?.appointments}
          onCreateAppointment={onCreateAppointment}
          patients={portalData?.patients}
        />
      )
    ),
    patients: (
      role === 'dentist' ? (
        <DentistPatientsPage
          currentView="patients"
          onCreateMedicalRecord={onCreateMedicalRecord}
          onUpdateMedicalRecord={onUpdateMedicalRecord}
          onCreatePrescription={onCreatePrescription}
          onUpdatePrescription={onUpdatePrescription}
          onLoadMedicalRecords={onLoadMedicalRecords}
          onLoadPrescriptions={onLoadPrescriptions}
          onRefreshProcedureCharges={onRefreshProcedureCharges}
          patients={portalData?.patients}
          procedureCharges={procedureChargesData}
        />
      ) : role === 'admin' || role === 'receptionist' ? (
        <ReceptionPatientDatabasePage
          onDeletePatient={onDeletePatient}
          onUpdatePatient={onUpdatePatient}
          patients={portalData?.patients}
        />
      ) : (
        <ReceptionPatientDatabasePage
          onDeletePatient={onDeletePatient}
          onUpdatePatient={onUpdatePatient}
          patients={portalData?.patients}
        />
      )
    ),
    sales: (
      <ReceptionPaymentsPage
        billing={portalData?.billing}
        dashboard={portalData?.dashboard}
        insurance={portalData?.insurance}
        pricing={portalData?.pricing ?? portalData?.settings?.pricing}
        onCreateFrontdeskBill={onCreateFrontdeskBill}
        onCreateBillingPayment={onCreateBillingPayment}
        onDeleteBilling={onDeleteBilling}
        onLoadReceipt={onLoadReceipt}
        patients={portalData?.patients}
      />
    ),
    billing: (
      <ReceptionPaymentsPage
        billing={portalData?.billing}
        insurance={portalData?.insurance}
        pricing={portalData?.pricing ?? portalData?.settings?.pricing}
        onCreateFrontdeskBill={onCreateFrontdeskBill}
        onCreateBillingPayment={onCreateBillingPayment}
        onDeleteBilling={onDeleteBilling}
        onLoadReceipt={onLoadReceipt}
        patients={portalData?.patients}
      />
    ),
    'assign-patient': (
      role === 'receptionist' ? (
        <ReceptionAssignPatientPage
          assignments={assignmentsData}
          onAssignPatient={onAssignPatient}
          onCompleteAssignment={onCompleteAssignment}
          onCancelAssignment={onCancelAssignment}
        />
      ) : (
        <div className="workspace-grid workspace-grid--split">
          <DataTable
            title="Assign patient queue"
            columns={[
              { key: 'folder', label: 'Folder' },
              { key: 'patient', label: 'Patient' },
              { key: 'visitReason', label: 'Visit reason' },
              { key: 'status', label: 'Status' },
            ]}
            rows={patientsRows}
            actionLabel="Queue to dentist"
          />
          <FormPanel
            title="Assign to clinician"
            description="Reflects the ASDental receptionist pattern where the desk controls the next handoff into the chair workflow."
            fields={[
              { label: 'Patient folder', placeholder: 'Search or enter folder ID' },
              { label: 'Dentist', placeholder: 'Choose dentist' },
              { label: 'Priority', placeholder: 'Standard, urgent, follow-up...' },
              { label: 'Desk note', placeholder: 'Assignment notes', type: 'textarea' },
            ]}
            actionLabel="Assign patient"
          />
        </div>
      )
    ),
    reports: (
      <PatientAssignmentReportsPage
        assignments={assignmentsData?.reportItems ? { ...assignmentsData, items: assignmentsData.reportItems } : assignmentsData}
        currentUser={user.name}
        role={role}
        staff={portalData?.staffDirectory ?? portalData?.staff}
      />
    ),
    'walkin-registration': (
      role === 'receptionist' ? (
        <ReceptionWalkinPage
          appointments={portalData?.appointments}
          assignments={assignmentsData}
          insurance={portalData?.insurance}
          pricing={portalData?.pricing ?? portalData?.settings?.pricing}
          onAssignPatient={onAssignPatient}
          onCreateAppointment={onCreateAppointment}
          onRegisterPatient={(values) => submitAndPrintReceipt(onRegisterPatient, values)}
          patients={portalData?.patients}
        />
      ) : (
        <div className="workspace-grid workspace-grid--split">
          <DataTable
            title="Walk-in registration log"
            columns={[
              { key: 'folder', label: 'Folder' },
              { key: 'patient', label: 'Patient' },
              { key: 'phone', label: 'Phone' },
              { key: 'visitReason', label: 'Visit reason' },
              { key: 'status', label: 'Status' },
            ]}
            rows={patientsRows}
            actionLabel="Open payment modal"
          />
          <FormPanel
            title="Register walk-in patient"
            description="Borrowing from ASDental, this desk form is for quick patient registration before payment or assignment."
            fields={[
              { label: 'First name', placeholder: 'Enter first name' },
              { label: 'Other names', placeholder: 'Optional middle names' },
              { label: 'Last name', placeholder: 'Enter last name' },
              { label: 'Phone', placeholder: '+233...' },
              { label: 'Visit reason', placeholder: 'Pain, consultation, review...' },
              { label: 'Old folder ID', placeholder: 'If returning from legacy records' },
              { label: 'Address', placeholder: 'Residential address', type: 'textarea' },
            ]}
            actionLabel="Register patient"
          />
        </div>
      )
    ),
    payments: (
      role === 'receptionist' ? (
        <ReceptionPaymentsPage
          billing={portalData?.billing}
          dashboard={portalData?.dashboard}
          insurance={portalData?.insurance}
          onCreateFrontdeskBill={onCreateFrontdeskBill}
          onCreateBillingPayment={onCreateBillingPayment}
          onDeleteBilling={onDeleteBilling}
          onLoadReceipt={onLoadReceipt}
          patients={portalData?.patients}
        />
      ) : (
        <div className="workspace-grid workspace-grid--split">
          <DataTable
            title="Reception payment queue"
            columns={[
              { key: 'bill', label: 'Bill' },
              { key: 'patient', label: 'Patient' },
              { key: 'amount', label: 'Amount' },
              { key: 'balance', label: 'Balance' },
              { key: 'status', label: 'Status' },
            ]}
            rows={billingRows}
            actionLabel="Process payment"
          />
          <FormPanel
            title="Process payment"
            description="Shaped by ASDental's receptionist payment flow with room for cash, MoMo, card, and insurance combinations."
            fields={[
              { label: 'Billing reference', placeholder: 'INV-00039' },
              { label: 'Payment method 1', placeholder: 'Cash, Mobile Money, Card, Insurance' },
              { label: 'Amount', placeholder: '0.00', type: 'number' },
              { label: 'Transaction ID', placeholder: 'Required for MoMo or card' },
              { label: 'Insurance covered amount', placeholder: 'Optional', type: 'number' },
              { label: 'Insurance company / notes', placeholder: 'Company, category, or desk note', type: 'textarea' },
            ]}
            actionLabel="Save payment"
          />
        </div>
      )
    ),
    'procedure-bills': (
      role === 'receptionist' ? (
        <ReceptionProcedureBillsPage
          billing={portalData?.billing}
          onCreateOrthodonticBill={onCreateOrthodonticBill}
          onCreateBillingPayment={onCreateBillingPayment}
          patients={portalData?.patients}
        />
      ) : (
        <FormPanel
          title="Procedure bills"
          description="This payment lane is reserved for reception."
          fields={[{ label: 'Note', placeholder: 'Procedure bill processing is available for reception only.', type: 'textarea' }]}
          actionLabel="Reception only"
        />
      )
    ),
    'past-receipts': (
      <PastReceiptsPage
        billing={portalData?.billing}
        onLoadReceipt={onLoadReceipt}
      />
    ),
    'procedure-charge': (
      role === 'dentist' ? (
        <ProcedureChargePage
          data={procedureChargesData}
          onCreateProcedureCharge={onCreateProcedureCharge}
          onDeleteProcedureChargeBilling={onDeleteProcedureChargeBilling}
          onRefreshProcedureCharges={onRefreshProcedureCharges}
          onUpdateProcedureChargeBilling={onUpdateProcedureChargeBilling}
        />
      ) : role === 'admin' ? (
        <AdminProcedureChargesPage
          data={procedureChargesData}
          onCreateProcedureCatalog={onCreateProcedureCatalog}
          onDeleteProcedureCatalog={onDeleteProcedureCatalog}
          onUpdateProcedureCatalog={onUpdateProcedureCatalog}
        />
      ) : (
        <FormPanel
          title="Procedure Charges"
          description="This space is reserved for dentists to create live procedure charges."
          fields={[
            { label: 'Dentist note', placeholder: 'Only dentists can work in this area right now.', type: 'textarea' },
          ]}
          actionLabel="Save draft"
        />
      )
    ),
    'medical-records': (
      role === 'dentist' ? (
        <DentistPatientsPage
          currentView="medical-records"
          onCreateMedicalRecord={onCreateMedicalRecord}
          onUpdateMedicalRecord={onUpdateMedicalRecord}
          onCreatePrescription={onCreatePrescription}
          onUpdatePrescription={onUpdatePrescription}
          onLoadMedicalRecords={onLoadMedicalRecords}
          onLoadPrescriptions={onLoadPrescriptions}
          onRefreshProcedureCharges={onRefreshProcedureCharges}
          assignments={assignmentsData}
          patients={portalData?.patients}
          procedureCharges={procedureChargesData}
        />
      ) : (
        <FormPanel
          title="Medical Records"
          description="This workspace is reserved for dentist clinical records."
          fields={[{ label: 'Note', placeholder: 'Clinical records are available for dentists.', type: 'textarea' }]}
          actionLabel="Save draft"
        />
      )
    ),
    'new-medical-record': (
      role === 'dentist' ? (
        <DentistPatientsPage
          currentView="new-medical-record"
          onCreateMedicalRecord={onCreateMedicalRecord}
          onUpdateMedicalRecord={onUpdateMedicalRecord}
          onCreatePrescription={onCreatePrescription}
          onUpdatePrescription={onUpdatePrescription}
          onLoadMedicalRecords={onLoadMedicalRecords}
          onLoadPrescriptions={onLoadPrescriptions}
          onRefreshProcedureCharges={onRefreshProcedureCharges}
          patients={portalData?.patients}
          procedureCharges={procedureChargesData}
        />
      ) : (
        <FormPanel
          title="New Medical Record"
          description="This workspace is reserved for dentist clinical records."
          fields={[{ label: 'Note', placeholder: 'Clinical records are available for dentists.', type: 'textarea' }]}
          actionLabel="Save draft"
        />
      )
    ),
    'prescription-history': (
      role === 'dentist' ? (
        <DentistPatientsPage
          currentView="prescription-history"
          onCreateMedicalRecord={onCreateMedicalRecord}
          onUpdateMedicalRecord={onUpdateMedicalRecord}
          onCreatePrescription={onCreatePrescription}
          onUpdatePrescription={onUpdatePrescription}
          onLoadMedicalRecords={onLoadMedicalRecords}
          onLoadPrescriptions={onLoadPrescriptions}
          onRefreshProcedureCharges={onRefreshProcedureCharges}
          patients={portalData?.patients}
          procedureCharges={procedureChargesData}
        />
      ) : (
        <FormPanel
          title="Prescription History"
          description="This workspace is reserved for dentist clinical records."
          fields={[{ label: 'Note', placeholder: 'Clinical records are available for dentists.', type: 'textarea' }]}
          actionLabel="Save draft"
        />
      )
    ),
    'new-prescription': (
      role === 'dentist' ? (
        <DentistPatientsPage
          currentView="new-prescription"
          onCreateMedicalRecord={onCreateMedicalRecord}
          onUpdateMedicalRecord={onUpdateMedicalRecord}
          onCreatePrescription={onCreatePrescription}
          onUpdatePrescription={onUpdatePrescription}
          onLoadMedicalRecords={onLoadMedicalRecords}
          onLoadPrescriptions={onLoadPrescriptions}
          onRefreshProcedureCharges={onRefreshProcedureCharges}
          patients={portalData?.patients}
          procedureCharges={procedureChargesData}
        />
      ) : (
        <FormPanel
          title="New Prescription"
          description="This workspace is reserved for dentist clinical records."
          fields={[{ label: 'Note', placeholder: 'Clinical records are available for dentists.', type: 'textarea' }]}
          actionLabel="Save draft"
        />
      )
    ),
    'patient-database': (
      role === 'receptionist' ? (
        <ReceptionPatientDatabasePage
          onDeletePatient={onDeletePatient}
          onUpdatePatient={onUpdatePatient}
          patients={portalData?.patients}
        />
      ) : (
        <DataTable
          title="Patient database"
          columns={[
            { key: 'folder', label: 'Folder' },
            { key: 'patient', label: 'Patient' },
            { key: 'phone', label: 'Phone' },
            { key: 'visitReason', label: 'Visit reason' },
            { key: 'status', label: 'Status' },
          ]}
          rows={patientsRows}
          actionLabel="Open record"
        />
      )
    ),
    reminders: (
      <div className="workspace-grid workspace-grid--split">
        <DataTable
          title="Patient reminders"
          columns={[
            { key: 'patient', label: 'Patient' },
            { key: 'note', label: 'Reminder' },
            { key: 'due', label: 'Due' },
          ]}
          rows={reminderRows}
          actionLabel="Send reminder"
        />
        <FormPanel
          title="Create reminder"
          description="Use this desk panel for follow-up calls, missed appointment nudges, and pre-visit confirmations."
          fields={[
            { label: 'Patient', placeholder: 'Select patient' },
            { label: 'Reminder type', placeholder: 'Call, SMS, WhatsApp, review...' },
            { label: 'Due date', placeholder: 'Select date', type: 'date' },
            { label: 'Reminder note', placeholder: 'What should be communicated?', type: 'textarea' },
          ]}
          actionLabel="Save reminder"
        />
      </div>
    ),
    'customer-service': (
      role === 'receptionist' ? (
        <ReceptionCustomerServicePage
          data={portalData?.customerService}
          onCreateTemplate={onCreateCustomerTemplate}
          onDeleteTemplate={onDeleteCustomerTemplate}
          onSendSms={onSendCustomerSms}
          onUpdateFollowUp={onUpdateFollowUp}
          onUpdateTemplate={onUpdateCustomerTemplate}
        />
      ) : (
        <div className="workspace-grid workspace-grid--split">
          <DataTable
            title="Customer service threads"
            columns={[
              { key: 'thread', label: 'Thread' },
              { key: 'latest', label: 'Latest message' },
              { key: 'participants', label: 'Participants' },
              { key: 'unread', label: 'Unread' },
            ]}
            rows={messageRows}
            actionLabel="Open thread"
          />
          <FormPanel
            title="Customer service note"
            description="A front-desk service lane for escalations, callbacks, and patient relationship follow-through."
            fields={[
              { label: 'Patient or thread', placeholder: 'Select patient or thread' },
              { label: 'Channel', placeholder: 'Desk call, SMS, WhatsApp...' },
              { label: 'Summary', placeholder: 'Short issue summary' },
              { label: 'Action note', placeholder: 'What should happen next?', type: 'textarea' },
            ]}
            actionLabel="Save service note"
          />
        </div>
      )
    ),
    insurance: (
        <ReceptionInsurancePage
          data={portalData?.insurance}
          onCreateInsuranceName={onCreateInsuranceName}
          onUpdateInsuranceName={onUpdateInsuranceName}
          onDeleteInsuranceName={onDeleteInsuranceName}
          onDeleteInsurance={onDeleteInsurance}
          onUpdateInsurance={onUpdateInsurance}
        />
    ),
    expenses: (
      role === 'admin' || role === 'receptionist' ? (
        <ReceptionExpensesPage
          data={portalData?.expenses}
          onCreateExpense={onCreateExpense}
          onDeleteExpense={onDeleteExpense}
          onUpdateExpense={onUpdateExpense}
        />
      ) : (
        <ReceptionExpensesPage
          data={portalData?.expenses}
          onCreateExpense={onCreateExpense}
          onDeleteExpense={onDeleteExpense}
          onUpdateExpense={onUpdateExpense}
        />
      )
    ),
    store: (
      role === 'admin' || role === 'receptionist' ? (
        <ReceptionStorePage
          data={portalData?.store}
          onCreateStoreItem={onCreateStoreItem}
          onDeleteStoreItem={onDeleteStoreItem}
          onProcessStoreSale={onProcessStoreSale}
          onUpdateStoreItem={onUpdateStoreItem}
        />
      ) : (
        <DataTable
          title="eDental store counter"
          columns={[
            { key: 'item', label: 'Item' },
            { key: 'sku', label: 'SKU' },
            { key: 'stock', label: 'Stock' },
            { key: 'status', label: 'Status' },
          ]}
          rows={storeRows}
          actionLabel="Open store"
        />
      )
    ),
    'store-monitor': (
      role === 'admin' ? (
        <AdminStoreMonitorPage
          data={portalData?.store}
          onNavigate={setCurrentView}
        />
      ) : (
        <ReceptionStorePage
          data={portalData?.store}
          onCreateStoreItem={onCreateStoreItem}
          onDeleteStoreItem={onDeleteStoreItem}
          onProcessStoreSale={onProcessStoreSale}
          onUpdateStoreItem={onUpdateStoreItem}
        />
      )
    ),
    'deletion-audit': (
      role === 'admin' ? (
        <AdminDeletionAuditPage
          data={portalData?.activityLog}
        />
      ) : (
        <FormPanel
          title="Deletion Audit"
          description="Audit tracking is reserved for admin users."
          fields={[{ label: 'Note', placeholder: 'Deletion audit is available for admins only.', type: 'textarea' }]}
          actionLabel="Admin only"
        />
      )
    ),
    messages: (
      <div className="workspace-grid workspace-grid--split">
        <DataTable
          title="Internal communication"
          columns={[
            { key: 'thread', label: 'Thread' },
            { key: 'latest', label: 'Latest message' },
            { key: 'participants', label: 'Participants' },
            { key: 'unread', label: 'Unread' },
          ]}
          rows={messageRows}
          actionLabel="Open inbox"
        />
        <FormPanel
          title="Compose update"
          description="Dentiplus leaves space for quick staff coordination without dropping out of the shell."
          fields={[
            { label: 'Recipient group', placeholder: 'Choose staff or team' },
            { label: 'Message subject', placeholder: 'Short operational subject' },
            { label: 'Message', placeholder: 'Type the update here', type: 'textarea' },
          ]}
          actionLabel="Send message"
        />
      </div>
    ),
    staff: (
      <AdminStaffPage
        branches={portalData?.settings?.branches ?? portalData?.staff?.branches ?? []}
        currentUserId={portalData?.session?.user?.staff_id ?? null}
        onCreateStaff={onCreateStaff}
        onDeleteStaff={onDeleteStaff}
        onNavigate={setCurrentView}
        onResetStaffPassword={onResetStaffPassword}
        staff={portalData?.staff}
        onUpdateStaff={onUpdateStaff}
      />
    ),
    database: (
      <AdminDatabasePage
        activeBranch={portalData?.dashboard?.selectedBranch ?? adminDashboardBranch}
        onDeleteDatabaseRow={onDeleteDatabaseRow}
        onLoadDatabaseDuplicates={onLoadDatabaseDuplicates}
        onLoadDatabaseMeta={onLoadDatabaseMeta}
        onLoadDatabaseRow={onLoadDatabaseRow}
        onLoadDatabaseTable={onLoadDatabaseTable}
        onNavigate={setCurrentView}
        onUpdateDatabaseRow={onUpdateDatabaseRow}
      />
    ),
    settings: role === 'admin' ? (
      <SettingsPanel
        branches={portalData?.settings?.branches ?? []}
        branding={branding}
        onCreateBranch={onCreateBranch}
        onSave={onSaveSettings}
        onSavePricing={onSavePricing}
        pricing={portalData?.settings?.pricing ?? portalData?.pricing}
        saving={settingsSaving}
      />
    ) : (
      <FormPanel
        title="Clinic settings"
        description="Settings access is reserved for admin users."
        fields={[
          { label: 'Clinic name', placeholder: branding?.clinicName ?? 'Dentiplus clinic name' },
          { label: 'Clinic email', placeholder: branding?.email ?? 'clinic@example.com' },
        ]}
        actionLabel="Admin only"
      />
    ),
  };

  const fallbackPanel = (
    <FormPanel
      title="Workspace extension point"
      description="This shell is ready for deeper role-specific modules without changing the underlying design language."
      fields={[
        { label: 'Module title', placeholder: 'Future Dentiplus module' },
        { label: 'Owner note', placeholder: 'Implementation note', type: 'textarea' },
      ]}
      actionLabel="Save draft"
    />
  );

  const isDatabaseFullscreen = currentView === 'database';

  return (
    <>
    <main className={`portal-shell ${isDatabaseFullscreen ? 'portal-shell--fullpage' : ''}`}>
      {isDatabaseFullscreen ? null : (
        <Sidebar
          branding={branding}
          role={ROLE_LABELS[role]}
          navSections={navSections}
          currentView={currentView}
          currentUser={user}
          isMobileOpen={mobileOpen}
          onNavigate={(view) => {
            setCurrentView(view);
            setMobileOpen(false);
          }}
          onClose={() => setMobileOpen(false)}
          onSignOut={onLogout}
        />
      )}

      <div className={`portal-main ${isDatabaseFullscreen ? 'portal-main--fullpage' : ''}`}>
        <HeaderHero
          branding={branding}
          branchOptions={role === 'admin' ? (portalData?.dashboard?.availableBranches ?? []) : []}
          currentPageLabel={currentPageLabel}
          hero={hero}
          dailyReportRole={role}
          dailyReportReceptionists={dailyReportReceptionists}
          onPreviewDailyReport={currentView === 'dashboard' && ['receptionist', 'admin'].includes(role) ? openDailyReportPreview : null}
          onToggleSidebar={() => setMobileOpen(true)}
          onSelectBranch={role === 'admin' ? onChangeAdminDashboardBranch : null}
          onSignOut={onLogout}
          selectedBranch={role === 'admin' ? (portalData?.dashboard?.selectedBranch ?? adminDashboardBranch) : ''}
          setTheme={setTheme}
          theme={theme}
          user={user}
        />
        <section className="content-stack">{panels[currentView] ?? fallbackPanel}</section>
        <FooterBar clinicName={branding?.clinicName} />
      </div>
    </main>
    <EndOfDayReportPreview isAdmin={role === 'admin'} onClose={() => setDailyReportPreview(null)} report={dailyReportPreview} />
    </>
  );
}

export default function App() {
  const [theme, setTheme] = useState(() => localStorage.getItem(THEME_KEY) ?? 'dark');
  const {
    bootState,
    loginError,
    loginLoading,
    portalData,
    assignmentsData,
    procedureChargesData,
    publicBranding,
    settingsSaving,
    mobileOpen,
    currentView,
    adminDashboardBranch,
    setCurrentView,
    setMobileOpen,
    handleAssignPatient,
    handleCancelAssignment,
    handleCreateAppointment,
    handleCreateBillingPayment,
    handleCreateFrontdeskBill,
    handleCreateOrthodonticBill,
    handleDeleteBilling,
    handleCreateProcedureCharge,
    handleUpdateProcedureChargeBilling,
    handleDeleteProcedureChargeBilling,
    handleCreateMedicalRecord,
    handleUpdateMedicalRecord,
    handleCreatePrescription,
    handleUpdatePrescription,
    handleUpdatePatient,
    handleDeletePatient,
    handleCreateCustomerTemplate,
    handleUpdateCustomerTemplate,
    handleDeleteCustomerTemplate,
    handleSendCustomerSms,
    handleUpdateFollowUp,
    handleUpdateInsurance,
    handleCreateInsuranceName,
    handleUpdateInsuranceName,
    handleDeleteInsuranceName,
    handleDeleteInsurance,
    handleCreateExpense,
    handleUpdateExpense,
    handleDeleteExpense,
    handleCreateStaff,
    handleUpdateStaff,
    handleDeleteStaff,
    handleResetStaffPassword,
    handleLoadDatabaseMeta,
    handleLoadDatabaseTable,
    handleLoadDatabaseRow,
    handleLoadDatabaseDuplicates,
    handleUpdateDatabaseRow,
    handleDeleteDatabaseRow,
    handleAdminDashboardBranchChange,
    handleCreateStoreItem,
    handleUpdateStoreItem,
    handleDeleteStoreItem,
    handleProcessStoreSale,
    handleLoadEndOfDayReport,
    handleCompleteAssignment,
    handleLogin,
    handleLoadReceipt,
    submitAndPrintReceipt,
    handleLoadMedicalRecords,
    handleLoadPrescriptions,
    handleLogout,
    handleRegisterPatient,
    handleSavePricing,
    handleSaveSettings,
    handleCreateProcedureCatalog,
    handleUpdateProcedureCatalog,
    handleDeleteProcedureCatalog,
    handleCreateBranch,
    refreshDentistWorkspace,
  } = useDentiplusPortal();

  async function handleRefreshDentistProcedureCharges() {
    await refreshDentistWorkspace();
  }

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem(THEME_KEY, theme);
  }, [theme]);

  if (bootState === 'restoring') {
    return <SessionRestore />;
  }

  if (bootState !== 'ready' || !portalData) {
    return (
      <LoginScreen
        branding={publicBranding}
        error={loginError}
        loading={loginLoading}
        onLogin={handleLogin}
        setTheme={setTheme}
        theme={theme}
      />
    );
  }

  return (
    <AppWorkspace
      branding={portalData?.settings?.branding ?? publicBranding}
      currentView={currentView}
      mobileOpen={mobileOpen}
      adminDashboardBranch={adminDashboardBranch}
      assignmentsData={assignmentsData}
      procedureChargesData={procedureChargesData}
      onAssignPatient={handleAssignPatient}
      onCreateAppointment={handleCreateAppointment}
      onCreateBillingPayment={handleCreateBillingPayment}
      onCreateFrontdeskBill={handleCreateFrontdeskBill}
      onCreateOrthodonticBill={handleCreateOrthodonticBill}
      onDeleteBilling={handleDeleteBilling}
      onCreateMedicalRecord={handleCreateMedicalRecord}
      onUpdateMedicalRecord={handleUpdateMedicalRecord}
      onCreatePrescription={handleCreatePrescription}
      onUpdatePrescription={handleUpdatePrescription}
      onCreateProcedureCharge={handleCreateProcedureCharge}
      onDeleteProcedureChargeBilling={handleDeleteProcedureChargeBilling}
      onCreateProcedureCatalog={handleCreateProcedureCatalog}
      onUpdateProcedureCatalog={handleUpdateProcedureCatalog}
      onDeleteProcedureCatalog={handleDeleteProcedureCatalog}
      onRefreshProcedureCharges={handleRefreshDentistProcedureCharges}
      onCompleteAssignment={handleCompleteAssignment}
      onCancelAssignment={handleCancelAssignment}
      onLoadMedicalRecords={handleLoadMedicalRecords}
      onLoadPrescriptions={handleLoadPrescriptions}
      onLoadReceipt={handleLoadReceipt}
      submitAndPrintReceipt={submitAndPrintReceipt}
      onUpdatePatient={handleUpdatePatient}
      onDeletePatient={handleDeletePatient}
      onCreateCustomerTemplate={handleCreateCustomerTemplate}
      onUpdateCustomerTemplate={handleUpdateCustomerTemplate}
      onDeleteCustomerTemplate={handleDeleteCustomerTemplate}
      onSendCustomerSms={handleSendCustomerSms}
      onUpdateFollowUp={handleUpdateFollowUp}
      onUpdateInsurance={handleUpdateInsurance}
      onCreateInsuranceName={handleCreateInsuranceName}
      onUpdateInsuranceName={handleUpdateInsuranceName}
      onDeleteInsuranceName={handleDeleteInsuranceName}
      onDeleteInsurance={handleDeleteInsurance}
      onCreateExpense={handleCreateExpense}
      onUpdateExpense={handleUpdateExpense}
      onDeleteExpense={handleDeleteExpense}
      onCreateStaff={handleCreateStaff}
      onUpdateStaff={handleUpdateStaff}
      onDeleteStaff={handleDeleteStaff}
      onResetStaffPassword={handleResetStaffPassword}
      onLoadDatabaseMeta={handleLoadDatabaseMeta}
      onLoadDatabaseTable={handleLoadDatabaseTable}
      onLoadDatabaseRow={handleLoadDatabaseRow}
      onLoadDatabaseDuplicates={handleLoadDatabaseDuplicates}
      onUpdateDatabaseRow={handleUpdateDatabaseRow}
      onDeleteDatabaseRow={handleDeleteDatabaseRow}
      onChangeAdminDashboardBranch={handleAdminDashboardBranchChange}
      onCreateStoreItem={handleCreateStoreItem}
      onUpdateStoreItem={handleUpdateStoreItem}
      onDeleteStoreItem={handleDeleteStoreItem}
      onProcessStoreSale={handleProcessStoreSale}
      onLoadDailyReport={handleLoadEndOfDayReport}
      onCreateBranch={handleCreateBranch}
      onLogout={handleLogout}
      onRegisterPatient={handleRegisterPatient}
      onSaveSettings={handleSaveSettings}
      onSavePricing={handleSavePricing}
      onUpdateProcedureChargeBilling={handleUpdateProcedureChargeBilling}
      portalData={portalData}
      setCurrentView={setCurrentView}
      setMobileOpen={setMobileOpen}
      settingsSaving={settingsSaving}
      setTheme={setTheme}
      theme={theme}
    />
  );
}
