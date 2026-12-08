# Beefit Gym Information Management System

A web system for Beefit Gym. Members register, log their fitness progress, and order programs online. Staff process orders and payments. Managers and admins run reports and manage accounts.

**Stack:** React 19 + Vite (client) · Node.js + Express (API) · MySQL / MariaDB (XAMPP)

```
database/IM101_Beefit_Database.sql   tables, constraints, 12 database objects, sample data
server/                              Express REST API (port 4000)
client/                              React single-page app (port 5173 in development)
```

## Setup

1. **Start MySQL.** Open the XAMPP Control Panel and click *Start* next to MySQL.
2. **Import the database.** This drops and recreates the `beefit_gym` database.
   - phpMyAdmin: go to *Import*, choose `database/IM101_Beefit_Database.sql`, then click *Go*.
   - Command line: `C:\xampp\mysql\bin\mysql.exe -u root < database\IM101_Beefit_Database.sql`
   - The demo accounts use a public password, so run this on localhost only.
3. **Install the dependencies:**
   ```
   cd server && npm install
   cd ../client && npm install
   ```
4. **Run it.** Pick one:
   - **Development** (two terminals): `cd server && npm run dev`, then `cd client && npm run dev`, and open http://localhost:5173
   - **Single server**: `cd client && npm run build`, then `cd ../server && npm start`, and open http://localhost:4000

The server reads these optional environment variables: `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`, `PORT`, and `JWT_SECRET`. Set `JWT_SECRET` anywhere other than your own machine. With `NODE_ENV=production` the server refuses to start without it. After 5 failed logins for the same email from the same address, login is locked for 15 minutes.

### Demo accounts (password `Beefit@123`)

| Role | Email | Can access |
|---|---|---|
| Admin | admin@beefit.com | Everything, including staff and member accounts and the audit log |
| Manager | liza.mendoza@beefit.com | Orders, payments, program catalog, members (view), reports |
| Cashier | andrea.lim@beefit.com | Orders and payments; programs and members (view only) |
| Trainer | marco.delarosa@beefit.com | Orders, programs and members (view only) |
| Member | juan.delacruz@example.com | Progress, catalog, cart, own orders, profile |

### Tests

`cd server && npm test` reloads the database, starts the API on port 4111, and checks every database object, both commit and rollback paths, role permissions, and CRUD. It reloads the clean sample data again when it finishes. Stop any server running on port 4000 first, because it loses its database connection when the database is recreated.

## Features (CC105 functional requirements)

| FR | Feature | Where to find it |
|---|---|---|
| 1 | Member registration with validation and unique email | Register page, or Members → Add member (Admin) |
| 2 | Login with role-based access | Login page; the sidebar shows only what the role may use |
| 3 | Progress tracking with a chart (weight and workout minutes) | My Progress: add, edit, delete records |
| 4 | Program catalog and cart | Programs → Add to cart → Cart (quantity 1–12) |
| 5 | Online order placement | Cart → Place order |
| 6 | Order processing and payments | Orders → open an order → Record payment / Update status |
| 7 | Sales, order, and member reports | Reports (Admin, Manager), printable to PDF |
| 8 | Staff and member account management | Staff Accounts, Members (Admin) |

## Database objects and where the app uses them

| Object | What it does | Triggered from |
|---|---|---|
| `txn_place_order` | Creates the order and all its line items in one transaction. Rolls back if any program is unavailable or missing, or a quantity is outside 1–12 | Cart → Place order (`POST /api/orders`) |
| `txn_record_payment` | Inserts the payment, then rolls back if it would overpay or reuses a reference number. Moves the order to Processing, or to Completed when fully paid | Orders → Record payment |
| `txn_cancel_order` | Marks payments Refunded, books the refund in the daily summary, then cancels the order. Rolls back everything if the order is already final | Orders → status Cancelled, or a member's *Cancel order* |
| `sp_register_member` | Checks the email is unique across members and staff, creates a unique username, inserts the member, and writes the audit log | Register page, Members → Add member |
| `sp_update_order_status` | Validates the status change; for Cancelled it **CALLs `txn_cancel_order`** | Orders → Update status |
| `sp_generate_sales_report` | Returns three result sets: totals, daily sales, and sales by program | Reports → Sales report |
| `fn_get_order_balance` | Total minus Paid payments | Every order list and detail, payment form, dashboards |
| `fn_member_status` | Returns Delinquent, Active, Pending, or Inactive, based on orders and program duration | Member dashboard banner, Members list, Member report |
| `fn_weight_change` | Latest weight minus first weight | Member dashboard, Members, Member report |
| `trg_payment_after_insert` (AFTER INSERT) | Adds the payment to `daily_sales_summary` | Every recorded payment, which feeds Reports and the dashboard chart |
| `trg_order_before_update` (BEFORE UPDATE) | Blocks changes to Completed or Cancelled orders, and blocks completing an order that still has a balance | Every order status change |
| `trg_program_after_update` (AFTER UPDATE) | Writes price and availability changes to `audit_log` | Programs → Edit, which shows up in the Audit Log |

### Showing the rollbacks in the UI

1. **Place order rollback:** as a member, add *HIIT Bootcamp* and another program to the cart. As staff, in Programs, set HIIT Bootcamp to *Unavailable*. Back as the member, click *Place order*. The app shows "HIIT Bootcamp is no longer available. Order was not placed.", and no order or line-item rows are created.
2. **Payment rollback:** open an order with a balance, choose *E-payment*, and enter the reference number `GC-1001`, which an earlier payment already uses. The app reports a duplicate reference and saves no payment. The overpayment case is covered by `npm test`, because the form already limits the amount to the balance.
3. **Cancel rollback (procedure → transaction → trigger):** open a *Completed* order, choose *Cancelled*, and click *Update*. `sp_update_order_status` calls `txn_cancel_order`. Refunds are written first, then the trigger rejects the order update, so the whole transaction rolls back and the payments stay *Paid*.
4. **Trigger guard:** pay part of an order, then try to set it to *Completed*. The app says "An order cannot be completed while it still has an unpaid balance."

## Changes from the CC105 paper, and why

- **The table is named `orders`**, not `order`, because ORDER is a reserved word in SQL.
- **Allowed values follow the domain constraints.** Membership is Regular, Premium, or Student. Payment method is Cash or E-payment, and E-payment requires a reference number. Order status adds *Processing*, which means partly paid. Payment status adds *Refunded*, needed for cancellations. Availability is Available or Unavailable.
- **`contact_number` and `date_of_birth` are optional for members**, because FR 1 requires only name, email, and password.
- **Deleting a staff member sets `staff_id` to NULL** in orders and programs instead of deleting those rows, so sales history is kept.
- **A program that has been ordered cannot be deleted** (`program_detail → program` is RESTRICT); set it to Unavailable instead. Other child rows cascade: member → orders → line items and payments, and member → progress records. The API refuses to delete members or orders that have payments, so paid history is never erased, and every delete is written to the audit log.
- **Added the `audit_log` and `daily_sales_summary` tables** (CC105 §3.6, accountability and reporting). Triggers and procedures fill them.
- **`updated_at` columns use `ON UPDATE CURRENT_TIMESTAMP`**, so the three triggers are reserved for real business rules.
