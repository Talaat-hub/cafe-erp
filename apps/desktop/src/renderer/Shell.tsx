import { useState, type ReactNode } from 'react';
import type { CafeBridge, Permission, SessionUser } from '@cafe-erp/contracts';
import { AccountPage } from './pages/AccountPage.tsx';
import { AttendancePage, ClockButtons } from './pages/AttendancePage.tsx';
import { CatalogPage } from './pages/CatalogPage.tsx';
import { CustomersPage } from './pages/CustomersPage.tsx';
import { DashboardPage } from './pages/DashboardPage.tsx';
import { InventoryPage } from './pages/InventoryPage.tsx';
import { PosPage } from './pages/PosPage.tsx';
import { RolesPage } from './pages/RolesPage.tsx';
import { SettingsPage } from './pages/SettingsPage.tsx';
import { UsersPage } from './pages/UsersPage.tsx';

/** Shown to the user for the single owner role (Principal 2026-11-17: "Admin"). */
export function roleLabel(role: string): string {
  return role === 'owner' ? 'admin' : role;
}

interface Page {
  id: string;
  label: string;
  /** Hidden from the menu without it; the Store Node checks again (GLB-007). */
  permission: Permission | null;
  render: (p: { bridge: CafeBridge; user: SessionUser; logout: () => void }) => ReactNode;
}

const PAGES: Page[] = [
  {
    id: 'home',
    label: 'Home',
    permission: null,
    render: ({ bridge, user }) => (
      <section data-testid="page-home">
        <h2>Welcome, {user.displayName}</h2>
        <p>Choose a section from the menu.</p>
        <ClockButtons bridge={bridge} />
      </section>
    ),
  },
  {
    id: 'dashboard',
    label: 'Dashboard',
    permission: 'dashboard.view',
    render: ({ bridge }) => <DashboardPage bridge={bridge} />,
  },
  {
    id: 'pos',
    label: 'POS',
    permission: 'sale.sell',
    render: ({ bridge, user }) => <PosPage bridge={bridge} user={user} />,
  },
  {
    id: 'catalog',
    label: 'Catalog',
    permission: 'catalog.view',
    render: ({ bridge, user }) => <CatalogPage bridge={bridge} user={user} />,
  },
  {
    id: 'customers',
    label: 'Customers',
    permission: 'customers.manage',
    render: ({ bridge }) => <CustomersPage bridge={bridge} />,
  },
  {
    id: 'inventory',
    label: 'Inventory',
    permission: 'stock.view',
    render: ({ bridge, user }) => <InventoryPage bridge={bridge} user={user} />,
  },
  {
    id: 'attendance',
    label: 'Attendance',
    permission: 'attendance.manage',
    render: ({ bridge }) => <AttendancePage bridge={bridge} />,
  },
  {
    id: 'users',
    label: 'Users',
    permission: 'users.manage',
    render: ({ bridge }) => <UsersPage bridge={bridge} />,
  },
  {
    id: 'roles',
    label: 'Roles',
    permission: 'roles.manage',
    render: ({ bridge, user }) => <RolesPage bridge={bridge} user={user} />,
  },
  {
    id: 'account',
    label: 'My password',
    permission: null,
    render: ({ bridge, logout }) => <AccountPage bridge={bridge} signedOut={logout} />,
  },
  {
    id: 'settings',
    label: 'Settings',
    permission: 'admin.settings',
    render: ({ bridge }) => <SettingsPage bridge={bridge} />,
  },
];

/** The signed-in app: a menu filtered by the user's permissions and the selected page. */
export function Shell({
  bridge,
  user,
  logout,
}: {
  bridge: CafeBridge;
  user: SessionUser;
  logout: () => void;
}) {
  const pages = PAGES.filter(
    (p) => p.permission === null || user.permissions.includes(p.permission),
  );
  const [current, setCurrent] = useState(pages[0]?.id ?? 'home');
  const page = pages.find((p) => p.id === current) ?? pages[0];

  return (
    <section className="shell" data-testid="signed-in">
      <nav className="sidebar" aria-label="Sections">
        <p className="who">
          <strong data-testid="user-name">{user.displayName}</strong>
          <br />
          <span data-testid="user-roles">{user.roles.map(roleLabel).join(', ')}</span> ·{' '}
          <span data-testid="user-method">{user.method === 'pin' ? 'PIN' : 'password'}</span>
        </p>
        <ul>
          {pages.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                data-testid={`nav-${p.id}`}
                aria-current={p.id === page?.id ? 'page' : undefined}
                onClick={() => {
                  setCurrent(p.id);
                }}
              >
                {p.label}
              </button>
            </li>
          ))}
        </ul>
        <button type="button" data-testid="logout" onClick={logout}>
          Sign out
        </button>
      </nav>
      <div className="content">{page?.render({ bridge, user, logout })}</div>
    </section>
  );
}
