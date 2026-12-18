import { HashRouter, Navigate, Route, Routes } from 'react-router-dom'
import { ConfigError } from './components/ConfigError'
import { AuthProvider } from './contexts/AuthContext'
import { PreferencesProvider } from './contexts/PreferencesContext'
import { ThemeProvider } from './contexts/ThemeContext'
import { ToastProvider } from './contexts/ToastContext'
import { Layout } from './components/Layout'
import { isSupabaseConfigured } from './lib/supabaseClient'
import { ProtectedRoute } from './components/ProtectedRoute'
import { DashboardPage } from './pages/Dashboard'
import { DebtsPage } from './pages/Debts'
import { ExpensesPage } from './pages/Expenses'
import { IncomePage } from './pages/Income'
import { LoginPage } from './pages/Login'
import { SignUpPage } from './pages/SignUp'
import { ChangePasswordPage } from './pages/ChangePassword'
import { WalletsPage } from './pages/Wallets'
import { CreditCardsPage } from './pages/CreditCards'
import { ReportsPage } from './pages/Reports'
import { IncomeReportsPage } from './pages/IncomeReports'
import { TransactionsPage } from './pages/Transactions'
import { GroceryListsPage } from './pages/GroceryLists'
import { GroceryListDetailPage } from './pages/GroceryListDetail'
import { SavedGroceryItemsPage } from './pages/SavedGroceryItems'
import { GroceryStoresPage } from './pages/GroceryStores'
import { TransfersPage } from './pages/Transfers'
import { BudgetsPage } from './pages/Budgets'

export default function App() {
  return (
    <ThemeProvider>
      <PreferencesProvider>
      {!isSupabaseConfigured ? (
        <ConfigError />
      ) : (
        <ToastProvider>
          <AuthProvider>
          {/* HashRouter avoids 404s on GitHub Pages refresh for project sites */}
          <HashRouter>
            <Routes>
              <Route path="/login" element={<LoginPage />} />
              <Route path="/signup" element={<SignUpPage />} />

              <Route element={<ProtectedRoute />}>
                <Route element={<Layout />}>
                  <Route path="/dashboard" element={<DashboardPage />} />
                  <Route path="/expenses" element={<ExpensesPage />} />
                  <Route path="/income" element={<IncomePage />} />
                  <Route path="/transactions" element={<TransactionsPage />} />
                  <Route path="/debts" element={<DebtsPage />} />
                  <Route path="/credit-cards" element={<CreditCardsPage />} />
                  <Route path="/savings" element={<Navigate to="/wallets" replace />} />
                  <Route path="/reports" element={<Navigate to="/reports/expenses" replace />} />
                  <Route path="/reports/expenses" element={<ReportsPage />} />
                  <Route path="/reports/income" element={<IncomeReportsPage />} />
                  <Route path="/wallets" element={<WalletsPage />} />
                  <Route path="/budgets" element={<BudgetsPage />} />
                  <Route path="/grocery" element={<GroceryListsPage />} />
                  <Route path="/saved-grocery-items" element={<SavedGroceryItemsPage />} />
                  <Route path="/grocery-stores" element={<GroceryStoresPage />} />
                  <Route path="/grocery/:listId" element={<GroceryListDetailPage />} />
                  <Route path="/change-password" element={<ChangePasswordPage />} />
                  <Route path="/transfers" element={<TransfersPage />} />
                </Route>
              </Route>

              <Route path="/" element={<Navigate to="/dashboard" replace />} />
              <Route path="*" element={<Navigate to="/dashboard" replace />} />
            </Routes>
          </HashRouter>
          </AuthProvider>
        </ToastProvider>
      )}
      </PreferencesProvider>
    </ThemeProvider>
  )
}
