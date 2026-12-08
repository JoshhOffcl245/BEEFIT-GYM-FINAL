-- =====================================================================
--  Beefit Information Management System (Beefit Gym)
--  IM101 Implementation - Database Script (MySQL 8 / MariaDB 10.6+)
--
--  Contents
--    1. Tables (primary keys, foreign keys, indexes, CHECK constraints, defaults)
--    2. Functions        fn_get_order_balance, fn_member_status, fn_weight_change
--    3. Triggers         trg_payment_after_insert, trg_order_before_update,
--                        trg_program_after_update
--    4. Transactions     txn_place_order, txn_record_payment, txn_cancel_order
--    5. Procedures       sp_register_member, sp_update_order_status (calls
--                        txn_cancel_order), sp_generate_sales_report
--    6. Sample data      (10+ rows in every main table)
--
--  Load:  mysql -u root -p < IM101_Beefit_Database.sql   (or phpMyAdmin > Import)
--  Demo accounts all use the password:  Beefit@123   (localhost use only)
-- =====================================================================

DROP DATABASE IF EXISTS beefit_gym;
CREATE DATABASE beefit_gym CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE beefit_gym;

-- =====================================================================
-- 1. TABLES
-- =====================================================================

-- MEMBER: gym members who register online (FR 1, 2, 5)
CREATE TABLE member (
    member_id          INT           NOT NULL AUTO_INCREMENT,
    full_name          VARCHAR(100)  NOT NULL,
    contact_number     VARCHAR(20)   NULL,          -- optional at sign-up (FR 1), filled in on the profile
    email_address      VARCHAR(100)  NOT NULL,
    date_of_birth      DATE          NULL,          -- optional at sign-up (FR 1)
    membership_type    VARCHAR(20)   NOT NULL DEFAULT 'Regular',
    registration_date  DATE          NOT NULL DEFAULT (CURRENT_DATE),
    username           VARCHAR(50)   NOT NULL,
    password           VARCHAR(255)  NOT NULL,      -- bcrypt hash, never plain text
    updated_at         TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT pk_member PRIMARY KEY (member_id),
    CONSTRAINT chk_member_type  CHECK (membership_type IN ('Regular', 'Premium', 'Student')),
    CONSTRAINT chk_member_email CHECK (email_address LIKE '_%@_%._%'),
    CONSTRAINT chk_member_name  CHECK (CHAR_LENGTH(TRIM(full_name)) >= 2)
) ENGINE = InnoDB;
CREATE UNIQUE INDEX member_username_index ON member (username);
CREATE UNIQUE INDEX member_email_index    ON member (email_address);

-- STAFF: employees; role controls access (Admin = administrator)
CREATE TABLE staff (
    staff_id        INT           NOT NULL AUTO_INCREMENT,
    full_name       VARCHAR(100)  NOT NULL,
    contact_number  VARCHAR(20)   NOT NULL,
    email_address   VARCHAR(100)  NOT NULL,
    role            VARCHAR(50)   NOT NULL DEFAULT 'Trainer',
    username        VARCHAR(50)   NOT NULL,
    password        VARCHAR(255)  NOT NULL,
    created_at      TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT pk_staff PRIMARY KEY (staff_id),
    CONSTRAINT chk_staff_role  CHECK (role IN ('Trainer', 'Cashier', 'Manager', 'Admin')),
    CONSTRAINT chk_staff_email CHECK (email_address LIKE '_%@_%._%')
) ENGINE = InnoDB;
CREATE UNIQUE INDEX staff_username_index ON staff (username);
CREATE UNIQUE INDEX staff_email_index    ON staff (email_address);

-- PROGRAM: the services catalog managed by staff (FR 4, 6)
CREATE TABLE program (
    program_id      INT            NOT NULL AUTO_INCREMENT,
    staff_id        INT            NULL,            -- staff member who manages the program
    program_name    VARCHAR(100)   NOT NULL,
    description     TEXT           NULL,
    price           DECIMAL(10,2)  NOT NULL,
    duration_weeks  INT            NOT NULL,
    availability    VARCHAR(20)    NOT NULL DEFAULT 'Available',
    updated_at      TIMESTAMP      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT pk_program PRIMARY KEY (program_id),
    CONSTRAINT fk_program_staff FOREIGN KEY (staff_id) REFERENCES staff (staff_id)
        ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT chk_program_price    CHECK (price > 0),
    CONSTRAINT chk_program_duration CHECK (duration_weeks > 0),
    CONSTRAINT chk_program_avail    CHECK (availability IN ('Available', 'Unavailable'))
) ENGINE = InnoDB;
CREATE UNIQUE INDEX program_name_index     ON program (program_name);
CREATE INDEX        program_staff_id_index ON program (staff_id);
CREATE INDEX        program_avail_index    ON program (availability);

-- ORDERS: a member's order of programs ("order" is a reserved word in SQL)
CREATE TABLE orders (
    order_id      INT            NOT NULL AUTO_INCREMENT,
    member_id     INT            NOT NULL,
    staff_id      INT            NULL,              -- staff who processed it; NULL while Pending
    order_date    DATETIME       NOT NULL DEFAULT CURRENT_TIMESTAMP,
    total_amount  DECIMAL(10,2)  NOT NULL DEFAULT 0.00,
    order_status  VARCHAR(20)    NOT NULL DEFAULT 'Pending',
    updated_at    TIMESTAMP      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT pk_orders PRIMARY KEY (order_id),
    CONSTRAINT fk_orders_member FOREIGN KEY (member_id) REFERENCES member (member_id)
        ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_orders_staff  FOREIGN KEY (staff_id)  REFERENCES staff (staff_id)
        ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT chk_orders_total  CHECK (total_amount >= 0),
    CONSTRAINT chk_orders_status CHECK (order_status IN ('Pending', 'Processing', 'Completed', 'Cancelled'))
) ENGINE = InnoDB;
CREATE INDEX order_member_id_index ON orders (member_id);
CREATE INDEX order_staff_id_index  ON orders (staff_id);
CREATE INDEX order_date_index      ON orders (order_date);
CREATE INDEX order_status_index    ON orders (order_status);

-- PROGRAM_DETAIL: the line items of an order
CREATE TABLE program_detail (
    program_detail_id  INT            NOT NULL AUTO_INCREMENT,
    order_id           INT            NOT NULL,
    program_id         INT            NOT NULL,
    quantity           INT            NOT NULL DEFAULT 1,
    subtotal           DECIMAL(10,2)  NOT NULL,     -- quantity x price at the time of the order
    CONSTRAINT pk_program_detail PRIMARY KEY (program_detail_id),
    CONSTRAINT fk_progdetail_order   FOREIGN KEY (order_id)   REFERENCES orders (order_id)
        ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_progdetail_program FOREIGN KEY (program_id) REFERENCES program (program_id)
        ON DELETE RESTRICT ON UPDATE CASCADE,      -- keeps order history; retire a program by marking it Unavailable
    CONSTRAINT chk_progdetail_qty      CHECK (quantity > 0),
    CONSTRAINT chk_progdetail_subtotal CHECK (subtotal >= 0)
) ENGINE = InnoDB;
CREATE INDEX progdetail_order_id_index   ON program_detail (order_id);
CREATE INDEX progdetail_program_id_index ON program_detail (program_id);

-- PAYMENT: payments recorded by staff against an order
CREATE TABLE payment (
    payment_id        INT            NOT NULL AUTO_INCREMENT,
    order_id          INT            NOT NULL,
    member_id         INT            NOT NULL,
    payment_date      DATETIME       NOT NULL DEFAULT CURRENT_TIMESTAMP,
    amount            DECIMAL(10,2)  NOT NULL,
    payment_method    VARCHAR(50)    NOT NULL DEFAULT 'Cash',
    reference_number  VARCHAR(100)   NULL,
    payment_status    VARCHAR(50)    NOT NULL DEFAULT 'Paid',
    notes             TEXT           NULL,
    CONSTRAINT pk_payment PRIMARY KEY (payment_id),
    CONSTRAINT fk_payment_order  FOREIGN KEY (order_id)  REFERENCES orders (order_id)
        ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_payment_member FOREIGN KEY (member_id) REFERENCES member (member_id)
        ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT chk_payment_amount CHECK (amount > 0),
    CONSTRAINT chk_payment_method CHECK (payment_method IN ('Cash', 'E-payment')),
    CONSTRAINT chk_payment_status CHECK (payment_status IN ('Paid', 'Pending', 'Refunded')),
    CONSTRAINT chk_payment_ref    CHECK (payment_method = 'Cash' OR reference_number IS NOT NULL)  -- GCash/Maya needs a reference no.
) ENGINE = InnoDB;
CREATE INDEX        payment_order_id_index  ON payment (order_id);
CREATE INDEX        payment_member_id_index ON payment (member_id);
CREATE UNIQUE INDEX payment_reference_index ON payment (reference_number);

-- PROGRESS_RECORD: fitness progress logged by the member (FR 3)
CREATE TABLE progress_record (
    progress_id           INT           NOT NULL AUTO_INCREMENT,
    member_id             INT           NOT NULL,
    date_recorded         DATE          NOT NULL,
    weight_kg             DECIMAL(5,2)  NULL,
    workout_duration_min  INT           NULL,
    notes                 TEXT          NULL,
    CONSTRAINT pk_progress_record PRIMARY KEY (progress_id),
    CONSTRAINT fk_progress_member FOREIGN KEY (member_id) REFERENCES member (member_id)
        ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT chk_progress_weight   CHECK (weight_kg IS NULL OR weight_kg BETWEEN 20 AND 350),
    CONSTRAINT chk_progress_duration CHECK (workout_duration_min IS NULL OR workout_duration_min BETWEEN 0 AND 600),
    CONSTRAINT chk_progress_has_data CHECK (weight_kg IS NOT NULL OR workout_duration_min IS NOT NULL)
) ENGINE = InnoDB;
CREATE INDEX progress_member_id_index ON progress_record (member_id, date_recorded);

-- AUDIT_LOG: accountability trail (CC105 3.6 "Automatic Audit Trails").
-- No foreign keys on purpose: log rows must survive deletion of the records they describe.
CREATE TABLE audit_log (
    log_id      INT           NOT NULL AUTO_INCREMENT,
    table_name  VARCHAR(50)   NOT NULL,
    record_id   INT           NOT NULL,
    action      VARCHAR(30)   NOT NULL,
    details     VARCHAR(500)  NULL,
    actor_type  VARCHAR(10)   NOT NULL DEFAULT 'system',
    actor_id    INT           NULL,
    logged_at   DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT pk_audit_log PRIMARY KEY (log_id),
    CONSTRAINT chk_audit_actor CHECK (actor_type IN ('member', 'staff', 'system'))
) ENGINE = InnoDB;
CREATE INDEX audit_record_index    ON audit_log (table_name, record_id);
CREATE INDEX audit_logged_at_index ON audit_log (logged_at);

-- DAILY_SALES_SUMMARY: summary table kept current by trg_payment_after_insert
-- (CC105 3.6 "Automated Summary Updates")
CREATE TABLE daily_sales_summary (
    summary_date   DATE           NOT NULL,
    gross_sales    DECIMAL(12,2)  NOT NULL DEFAULT 0.00,
    refunds        DECIMAL(12,2)  NOT NULL DEFAULT 0.00,
    payment_count  INT            NOT NULL DEFAULT 0,
    updated_at     TIMESTAMP      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT pk_daily_sales_summary PRIMARY KEY (summary_date),
    CONSTRAINT chk_summary_values CHECK (gross_sales >= 0 AND refunds >= 0 AND payment_count >= 0)
) ENGINE = InnoDB;


DELIMITER $$

-- =====================================================================
-- 2. FUNCTIONS
-- =====================================================================

-- fn_get_order_balance: amount still owed on an order (total - paid payments).
-- Used by: Orders screens (balance column), payment form, txn_record_payment, order report.
CREATE FUNCTION fn_get_order_balance(p_order_id INT)
RETURNS DECIMAL(10,2)
READS SQL DATA
BEGIN
    DECLARE v_total DECIMAL(10,2);
    DECLARE v_paid  DECIMAL(10,2);

    SET v_total = (SELECT total_amount FROM orders WHERE order_id = p_order_id);
    IF v_total IS NULL THEN
        RETURN NULL;
    END IF;

    SET v_paid = (SELECT COALESCE(SUM(amount), 0)
                  FROM payment
                  WHERE order_id = p_order_id AND payment_status = 'Paid');
    RETURN v_total - v_paid;
END$$

-- fn_member_status: membership standing (CC105 Transaction Map
-- "Members Registration Accountability": check payments -> check activity -> status).
--   Delinquent : an open order still unpaid more than 7 days after it was placed
--   Active     : enrolled in a fully paid program that has not yet ended
--   Pending    : has an open order awaiting payment (within the 7-day grace period)
--   Inactive   : none of the above
-- Used by: member dashboard, Members screen, member report.
CREATE FUNCTION fn_member_status(p_member_id INT)
RETURNS VARCHAR(12)
READS SQL DATA
BEGIN
    IF EXISTS (SELECT 1 FROM orders o
               WHERE o.member_id = p_member_id
                 AND o.order_status IN ('Pending', 'Processing')
                 AND o.order_date < NOW() - INTERVAL 7 DAY
                 AND fn_get_order_balance(o.order_id) > 0) THEN
        RETURN 'Delinquent';
    END IF;

    -- a program bought with quantity N runs for N x duration_weeks
    IF EXISTS (SELECT 1 FROM orders o
               JOIN program_detail d ON d.order_id = o.order_id
               JOIN program p        ON p.program_id = d.program_id
               WHERE o.member_id = p_member_id
                 AND o.order_status = 'Completed'
                 AND o.order_date + INTERVAL (p.duration_weeks * d.quantity) WEEK >= NOW()) THEN
        RETURN 'Active';
    END IF;

    IF EXISTS (SELECT 1 FROM orders o
               WHERE o.member_id = p_member_id
                 AND o.order_status IN ('Pending', 'Processing')) THEN
        RETURN 'Pending';
    END IF;

    RETURN 'Inactive';
END$$

-- fn_weight_change: latest weight minus first recorded weight, in kg
-- (negative = weight lost). NULL when the member has no weight records.
-- Used by: Progress screen summary, member dashboard, member report.
CREATE FUNCTION fn_weight_change(p_member_id INT)
RETURNS DECIMAL(6,2)
READS SQL DATA
BEGIN
    DECLARE v_first DECIMAL(5,2);
    DECLARE v_last  DECIMAL(5,2);

    SET v_first = (SELECT weight_kg FROM progress_record
                   WHERE member_id = p_member_id AND weight_kg IS NOT NULL
                   ORDER BY date_recorded ASC, progress_id ASC LIMIT 1);
    SET v_last  = (SELECT weight_kg FROM progress_record
                   WHERE member_id = p_member_id AND weight_kg IS NOT NULL
                   ORDER BY date_recorded DESC, progress_id DESC LIMIT 1);
    RETURN v_last - v_first;
END$$


-- =====================================================================
-- 3. TRIGGERS
-- =====================================================================

-- trg_payment_after_insert (AFTER INSERT): keeps daily_sales_summary current
-- so reports read one row per day instead of scanning every payment.
CREATE TRIGGER trg_payment_after_insert
AFTER INSERT ON payment
FOR EACH ROW
BEGIN
    IF NEW.payment_status = 'Paid' THEN
        INSERT INTO daily_sales_summary (summary_date, gross_sales, payment_count)
        VALUES (DATE(NEW.payment_date), NEW.amount, 1)
        ON DUPLICATE KEY UPDATE
            gross_sales   = gross_sales + NEW.amount,
            payment_count = payment_count + 1;
    END IF;
END$$

-- trg_order_before_update (BEFORE UPDATE): order business rules enforced by the database
--   1. Completed and Cancelled orders are final: status and total can no longer change.
--   2. An order cannot be marked Completed while it still has an unpaid balance.
--   3. Orders only move forward: once out of Pending they cannot go back to Pending
--      (otherwise a paid order could be reopened and cancelled by the member as a refund).
CREATE TRIGGER trg_order_before_update
BEFORE UPDATE ON orders
FOR EACH ROW
BEGIN
    IF OLD.order_status IN ('Completed', 'Cancelled')
       AND (NEW.order_status <> OLD.order_status OR NEW.total_amount <> OLD.total_amount) THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'Completed or cancelled orders are final and cannot be changed.';
    END IF;

    IF NEW.order_status = 'Completed' AND OLD.order_status <> 'Completed'
       AND NEW.total_amount - (SELECT COALESCE(SUM(amount), 0) FROM payment
                               WHERE order_id = NEW.order_id AND payment_status = 'Paid') > 0 THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'An order cannot be completed while it still has an unpaid balance.';
    END IF;

    IF NEW.order_status = 'Pending' AND OLD.order_status <> 'Pending' THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'An order cannot be moved back to Pending.';
    END IF;
END$$

-- trg_program_after_update (AFTER UPDATE): audit trail for catalog price and
-- availability changes, recording the staff member who made them.
CREATE TRIGGER trg_program_after_update
AFTER UPDATE ON program
FOR EACH ROW
BEGIN
    IF OLD.price <> NEW.price THEN
        INSERT INTO audit_log (table_name, record_id, action, details, actor_type, actor_id)
        VALUES ('program', NEW.program_id, 'PRICE_CHANGE',
                CONCAT(NEW.program_name, ': price changed from ', OLD.price, ' to ', NEW.price),
                IF(NEW.staff_id IS NULL, 'system', 'staff'), NEW.staff_id);
    END IF;

    IF OLD.availability <> NEW.availability THEN
        INSERT INTO audit_log (table_name, record_id, action, details, actor_type, actor_id)
        VALUES ('program', NEW.program_id, 'AVAILABILITY_CHANGE',
                CONCAT(NEW.program_name, ': ', OLD.availability, ' -> ', NEW.availability),
                IF(NEW.staff_id IS NULL, 'system', 'staff'), NEW.staff_id);
    END IF;
END$$


-- =====================================================================
-- 4. TRANSACTIONS
-- =====================================================================

-- txn_place_order: a member checks out a cart (core business process).
--   INSERT orders -> INSERT program_detail per item -> UPDATE orders.total_amount -> INSERT audit_log
--   If any program is missing, unavailable, or has a bad quantity, the whole order ROLLS BACK.
--   p_items is a JSON array: [{"program_id": 1, "quantity": 2}, ...]
CREATE PROCEDURE txn_place_order(IN p_member_id INT, IN p_items TEXT, OUT p_order_id INT)
BEGIN
    DECLARE v_count      INT;
    DECLARE v_i          INT DEFAULT 0;
    DECLARE v_program_id INT;
    DECLARE v_qty        INT;
    DECLARE v_price      DECIMAL(10,2);
    DECLARE v_avail      VARCHAR(20);
    DECLARE v_name       VARCHAR(100);
    DECLARE v_total      DECIMAL(10,2);
    DECLARE v_msg        VARCHAR(128);

    DECLARE EXIT HANDLER FOR SQLEXCEPTION
    BEGIN
        ROLLBACK;
        RESIGNAL;
    END;

    IF p_items IS NULL OR NOT JSON_VALID(p_items) OR JSON_LENGTH(p_items) = 0 THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'An order must contain at least one program.';
    END IF;
    SET v_count = JSON_LENGTH(p_items);

    START TRANSACTION;

    INSERT INTO orders (member_id, order_status, total_amount)
    VALUES (p_member_id, 'Pending', 0);
    SET p_order_id = LAST_INSERT_ID();

    WHILE v_i < v_count DO
        SET v_program_id = JSON_UNQUOTE(JSON_EXTRACT(p_items, CONCAT('$[', v_i, '].program_id')));
        SET v_qty        = JSON_UNQUOTE(JSON_EXTRACT(p_items, CONCAT('$[', v_i, '].quantity')));
        SET v_price = NULL, v_avail = NULL, v_name = NULL;

        -- FOR UPDATE locks the program row so its price/availability cannot change mid-order
        SELECT price, availability, program_name
          INTO v_price, v_avail, v_name
          FROM program WHERE program_id = v_program_id
           FOR UPDATE;

        IF v_price IS NULL THEN
            SET v_msg = CONCAT('Program #', COALESCE(v_program_id, '?'), ' does not exist. Order cancelled.');
            SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_msg;
        END IF;
        IF v_avail <> 'Available' THEN
            SET v_msg = LEFT(CONCAT(v_name, ' is no longer available. Order was not placed.'), 128);
            SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_msg;
        END IF;
        IF v_qty IS NULL OR v_qty < 1 OR v_qty > 12 THEN
            SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Quantity must be between 1 and 12.';
        END IF;

        INSERT INTO program_detail (order_id, program_id, quantity, subtotal)
        VALUES (p_order_id, v_program_id, v_qty, v_qty * v_price);

        SET v_i = v_i + 1;
    END WHILE;

    SET v_total = (SELECT SUM(subtotal) FROM program_detail WHERE order_id = p_order_id);
    UPDATE orders SET total_amount = v_total WHERE order_id = p_order_id;

    INSERT INTO audit_log (table_name, record_id, action, details, actor_type, actor_id)
    VALUES ('orders', p_order_id, 'CREATE',
            CONCAT('Order placed with ', v_count, ' item(s), total ', v_total), 'member', p_member_id);

    COMMIT;
END$$

-- txn_record_payment: staff records a payment (CC105 Transaction Map "Payment of Fees").
--   lock order -> INSERT payment (fires trg_payment_after_insert) -> re-check balance
--   -> UPDATE order status (Processing / Completed) -> INSERT audit_log
--   Overpayment, a duplicate reference number, or a closed order ROLLS BACK everything,
--   including the daily_sales_summary change made by the trigger.
CREATE PROCEDURE txn_record_payment(
    IN  p_order_id   INT,
    IN  p_staff_id   INT,
    IN  p_amount     DECIMAL(10,2),
    IN  p_method     VARCHAR(50),
    IN  p_reference  VARCHAR(100),
    IN  p_notes      TEXT,
    OUT p_payment_id INT)
BEGIN
    DECLARE v_member_id INT;
    DECLARE v_status    VARCHAR(20);
    DECLARE v_balance   DECIMAL(10,2);
    DECLARE v_msg       VARCHAR(128);

    DECLARE EXIT HANDLER FOR SQLEXCEPTION
    BEGIN
        ROLLBACK;
        RESIGNAL;
    END;

    START TRANSACTION;

    SELECT member_id, order_status INTO v_member_id, v_status
      FROM orders WHERE order_id = p_order_id
       FOR UPDATE;

    IF v_member_id IS NULL THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Order not found.';
    END IF;
    IF v_status IN ('Completed', 'Cancelled') THEN
        SET v_msg = CONCAT('This order is already ', v_status, '. No payment can be recorded.');
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_msg;
    END IF;

    INSERT INTO payment (order_id, member_id, amount, payment_method, reference_number, payment_status, notes)
    VALUES (p_order_id, v_member_id, p_amount, p_method, NULLIF(TRIM(p_reference), ''), 'Paid', NULLIF(TRIM(p_notes), ''));
    SET p_payment_id = LAST_INSERT_ID();

    SET v_balance = fn_get_order_balance(p_order_id);
    IF v_balance < 0 THEN
        SET v_msg = CONCAT('Payment exceeds the outstanding balance by ', -v_balance, '. Nothing was saved.');
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_msg;
    END IF;

    UPDATE orders
       SET order_status = IF(v_balance = 0, 'Completed', 'Processing'),
           staff_id     = p_staff_id
     WHERE order_id = p_order_id;

    INSERT INTO audit_log (table_name, record_id, action, details, actor_type, actor_id)
    VALUES ('payment', p_payment_id, 'PAYMENT',
            CONCAT('Order #', p_order_id, ': ', p_method, ' payment of ', p_amount, ', balance now ', v_balance),
            'staff', p_staff_id);

    COMMIT;
END$$

-- txn_cancel_order: cancels an order and refunds what was paid.
--   record refund in daily_sales_summary -> UPDATE payments to Refunded
--   -> UPDATE order to Cancelled (trg_order_before_update rejects final orders) -> INSERT audit_log
--   Cancelling a Completed order fails at the order update, so the refund
--   statements that already ran are ROLLED BACK.
CREATE PROCEDURE txn_cancel_order(IN p_order_id INT, IN p_staff_id INT)
BEGIN
    DECLARE v_member_id INT;
    DECLARE v_refund    DECIMAL(10,2);

    DECLARE EXIT HANDLER FOR SQLEXCEPTION
    BEGIN
        ROLLBACK;
        RESIGNAL;
    END;

    START TRANSACTION;

    SELECT member_id INTO v_member_id FROM orders WHERE order_id = p_order_id FOR UPDATE;
    IF v_member_id IS NULL THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Order not found.';
    END IF;

    SET v_refund = (SELECT COALESCE(SUM(amount), 0) FROM payment
                    WHERE order_id = p_order_id AND payment_status = 'Paid');

    IF v_refund > 0 THEN
        INSERT INTO daily_sales_summary (summary_date, refunds)
        VALUES (CURRENT_DATE, v_refund)
        ON DUPLICATE KEY UPDATE refunds = refunds + v_refund;

        UPDATE payment SET payment_status = 'Refunded'
         WHERE order_id = p_order_id AND payment_status = 'Paid';
    END IF;

    UPDATE orders
       SET order_status = 'Cancelled',
           staff_id     = COALESCE(p_staff_id, staff_id)
     WHERE order_id = p_order_id;

    INSERT INTO audit_log (table_name, record_id, action, details, actor_type, actor_id)
    VALUES ('orders', p_order_id, 'CANCEL',
            CONCAT('Order cancelled, refunded ', v_refund),
            IF(p_staff_id IS NULL, 'member', 'staff'), COALESCE(p_staff_id, v_member_id));

    COMMIT;
END$$


-- =====================================================================
-- 5. STORED PROCEDURES
-- =====================================================================

-- sp_register_member: registers a member (CC105 Transaction Map "Member Registration").
--   Rejects an email already used by any member OR staff account, derives a unique
--   username from the email, saves the member and logs the registration.
--   Used by: Register page (self sign-up) and Admin > Members > Add member.
CREATE PROCEDURE sp_register_member(
    IN  p_full_name       VARCHAR(100),
    IN  p_email           VARCHAR(100),
    IN  p_password_hash   VARCHAR(255),
    IN  p_contact         VARCHAR(20),
    IN  p_dob             DATE,
    IN  p_membership_type VARCHAR(20),
    IN  p_created_by      INT,            -- staff_id of the admin, NULL for self sign-up
    OUT p_member_id       INT)
BEGIN
    DECLARE v_base     VARCHAR(40);
    DECLARE v_username VARCHAR(50);
    DECLARE v_suffix   INT DEFAULT 0;

    SET p_email = LOWER(TRIM(p_email));

    IF EXISTS (SELECT 1 FROM member WHERE email_address = p_email)
       OR EXISTS (SELECT 1 FROM staff WHERE email_address = p_email) THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'This email address is already registered.';
    END IF;

    SET v_base = LEFT(REGEXP_REPLACE(SUBSTRING_INDEX(p_email, '@', 1), '[^a-z0-9._]', ''), 40);
    IF v_base IS NULL OR v_base = '' THEN
        SET v_base = 'member';
    END IF;
    SET v_username = v_base;
    WHILE EXISTS (SELECT 1 FROM member WHERE username = v_username) DO
        SET v_suffix = v_suffix + 1;
        SET v_username = CONCAT(v_base, v_suffix);
    END WHILE;

    INSERT INTO member (full_name, contact_number, email_address, date_of_birth,
                        membership_type, registration_date, username, password)
    VALUES (TRIM(p_full_name), NULLIF(TRIM(p_contact), ''), p_email, p_dob,
            COALESCE(NULLIF(p_membership_type, ''), 'Regular'), CURRENT_DATE, v_username, p_password_hash);
    SET p_member_id = LAST_INSERT_ID();

    INSERT INTO audit_log (table_name, record_id, action, details, actor_type, actor_id)
    VALUES ('member', p_member_id, 'REGISTER',
            CONCAT('Member registered: ', TRIM(p_full_name), ' (', v_username, ')'),
            IF(p_created_by IS NULL, 'member', 'staff'), COALESCE(p_created_by, p_member_id));
END$$

-- sp_update_order_status: staff moves an order through its workflow.
--   Cancelling CALLS txn_cancel_order so refunds and cancellation happen atomically;
--   other changes are validated here and by trg_order_before_update, then logged.
--   p_staff_id NULL = member cancelling their own Pending order.
--   Used by: Orders screen status selector (staff) and My Orders > Cancel (member).
CREATE PROCEDURE sp_update_order_status(IN p_order_id INT, IN p_staff_id INT, IN p_new_status VARCHAR(20))
BEGIN
    DECLARE v_old VARCHAR(20);
    DECLARE v_msg VARCHAR(128);

    SET v_old = (SELECT order_status FROM orders WHERE order_id = p_order_id);
    IF v_old IS NULL THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Order not found.';
    END IF;
    IF p_new_status NOT IN ('Pending', 'Processing', 'Completed', 'Cancelled') THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Invalid order status.';
    END IF;
    IF p_new_status = v_old THEN
        SET v_msg = CONCAT('Order is already ', v_old, '.');
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_msg;
    END IF;

    IF p_new_status = 'Cancelled' THEN
        CALL txn_cancel_order(p_order_id, p_staff_id);
    ELSE
        UPDATE orders
           SET order_status = p_new_status,
               staff_id     = COALESCE(p_staff_id, staff_id)
         WHERE order_id = p_order_id;

        INSERT INTO audit_log (table_name, record_id, action, details, actor_type, actor_id)
        VALUES ('orders', p_order_id, 'STATUS_CHANGE', CONCAT('Status ', v_old, ' -> ', p_new_status),
                'staff', p_staff_id);
    END IF;
END$$

-- sp_generate_sales_report: sales report for a date range (FR 7). Returns 3 result sets:
--   1. totals  2. daily breakdown (from daily_sales_summary)  3. sales per program
--   Used by: Reports > Sales report.
CREATE PROCEDURE sp_generate_sales_report(IN p_from DATE, IN p_to DATE)
BEGIN
    IF p_from IS NULL OR p_to IS NULL OR p_from > p_to THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Invalid date range: start date must be on or before end date.';
    END IF;

    SELECT COALESCE(SUM(s.gross_sales), 0)                   AS gross_sales,
           COALESCE(SUM(s.refunds), 0)                       AS refunds,
           COALESCE(SUM(s.gross_sales - s.refunds), 0)       AS net_sales,
           COALESCE(SUM(s.payment_count), 0)                 AS payment_count,
           (SELECT COUNT(*) FROM orders
             WHERE DATE(order_date) BETWEEN p_from AND p_to) AS orders_placed,
           (SELECT COUNT(*) FROM orders
             WHERE DATE(order_date) BETWEEN p_from AND p_to
               AND order_status = 'Completed')               AS orders_completed
      FROM daily_sales_summary s
     WHERE s.summary_date BETWEEN p_from AND p_to;

    SELECT summary_date, gross_sales, refunds,
           gross_sales - refunds AS net_sales, payment_count
      FROM daily_sales_summary
     WHERE summary_date BETWEEN p_from AND p_to
     ORDER BY summary_date;

    SELECT p.program_id, p.program_name,
           SUM(d.quantity) AS units_sold,
           SUM(d.subtotal) AS revenue
      FROM program_detail d
      JOIN orders  o ON o.order_id = d.order_id
      JOIN program p ON p.program_id = d.program_id
     WHERE o.order_status = 'Completed'
       AND DATE(o.order_date) BETWEEN p_from AND p_to
     GROUP BY p.program_id, p.program_name
     ORDER BY revenue DESC;
END$$

DELIMITER ;


-- =====================================================================
-- 6. SAMPLE DATA   (all demo passwords: Beefit@123)
-- =====================================================================

INSERT INTO staff (staff_id, full_name, contact_number, email_address, role, username, password) VALUES
(1,  'Ramon Villanueva',  '09171234501', 'admin@beefit.com',            'Admin',   'admin',      '$2b$10$JQmYQMjTQIfKOwJYu/eVeOSR5.Dm//uMnz1TqUwW6q4L9HL8l3xBO'),
(2,  'Liza Mendoza',      '09171234502', 'liza.mendoza@beefit.com',     'Manager', 'lmendoza',   '$2b$10$JQmYQMjTQIfKOwJYu/eVeOSR5.Dm//uMnz1TqUwW6q4L9HL8l3xBO'),
(3,  'Paolo Garcia',      '09171234503', 'paolo.garcia@beefit.com',     'Manager', 'pgarcia',    '$2b$10$JQmYQMjTQIfKOwJYu/eVeOSR5.Dm//uMnz1TqUwW6q4L9HL8l3xBO'),
(4,  'Andrea Lim',        '09171234504', 'andrea.lim@beefit.com',       'Cashier', 'alim',       '$2b$10$JQmYQMjTQIfKOwJYu/eVeOSR5.Dm//uMnz1TqUwW6q4L9HL8l3xBO'),
(5,  'Jerome Castillo',   '09171234505', 'jerome.castillo@beefit.com',  'Cashier', 'jcastillo',  '$2b$10$JQmYQMjTQIfKOwJYu/eVeOSR5.Dm//uMnz1TqUwW6q4L9HL8l3xBO'),
(6,  'Kristine Bautista', '09171234506', 'kristine.bautista@beefit.com','Cashier', 'kbautista',  '$2b$10$JQmYQMjTQIfKOwJYu/eVeOSR5.Dm//uMnz1TqUwW6q4L9HL8l3xBO'),
(7,  'Marco Dela Rosa',   '09171234507', 'marco.delarosa@beefit.com',   'Trainer', 'mdelarosa',  '$2b$10$JQmYQMjTQIfKOwJYu/eVeOSR5.Dm//uMnz1TqUwW6q4L9HL8l3xBO'),
(8,  'Bea Navarro',       '09171234508', 'bea.navarro@beefit.com',      'Trainer', 'bnavarro',   '$2b$10$JQmYQMjTQIfKOwJYu/eVeOSR5.Dm//uMnz1TqUwW6q4L9HL8l3xBO'),
(9,  'Gabriel Torres',    '09171234509', 'gabriel.torres@beefit.com',   'Trainer', 'gtorres',    '$2b$10$JQmYQMjTQIfKOwJYu/eVeOSR5.Dm//uMnz1TqUwW6q4L9HL8l3xBO'),
(10, 'Camille Aquino',    '09171234510', 'camille.aquino@beefit.com',   'Trainer', 'caquino',    '$2b$10$JQmYQMjTQIfKOwJYu/eVeOSR5.Dm//uMnz1TqUwW6q4L9HL8l3xBO');

INSERT INTO member (member_id, full_name, contact_number, email_address, date_of_birth, membership_type, registration_date, username, password) VALUES
(1,  'Juan Dela Cruz',     '09181112201', 'juan.delacruz@example.com',   '1998-04-12', 'Regular', '2026-10-28', 'juan.delacruz',   '$2b$10$JQmYQMjTQIfKOwJYu/eVeOSR5.Dm//uMnz1TqUwW6q4L9HL8l3xBO'),
(2,  'Maria Clara Santos', '09181112202', 'maria.santos@example.com',    '2000-09-03', 'Premium', '2026-10-30', 'maria.santos',    '$2b$10$JQmYQMjTQIfKOwJYu/eVeOSR5.Dm//uMnz1TqUwW6q4L9HL8l3xBO'),
(3,  'Kevin Ramos',        '09181112203', 'kevin.ramos@example.com',     '2004-01-22', 'Student', '2026-11-01', 'kevin.ramos',     '$2b$10$JQmYQMjTQIfKOwJYu/eVeOSR5.Dm//uMnz1TqUwW6q4L9HL8l3xBO'),
(4,  'Angelica Flores',    '09181112204', 'angelica.flores@example.com', '1995-06-30', 'Regular', '2026-11-04', 'angelica.flores', '$2b$10$JQmYQMjTQIfKOwJYu/eVeOSR5.Dm//uMnz1TqUwW6q4L9HL8l3xBO'),
(5,  'Rafael Mercado',     '09181112205', 'rafael.mercado@example.com',  '1990-12-15', 'Premium', '2026-11-10', 'rafael.mercado',  '$2b$10$JQmYQMjTQIfKOwJYu/eVeOSR5.Dm//uMnz1TqUwW6q4L9HL8l3xBO'),
(6,  'Patricia Gonzales',  '09181112206', 'patricia.g@example.com',      '1997-03-08', 'Regular', '2026-11-15', 'patricia.g',      '$2b$10$JQmYQMjTQIfKOwJYu/eVeOSR5.Dm//uMnz1TqUwW6q4L9HL8l3xBO'),
(7,  'Joshua Fernandez',   '09181112207', 'joshua.fernandez@example.com','2003-07-19', 'Student', '2026-11-18', 'joshua.fernandez','$2b$10$JQmYQMjTQIfKOwJYu/eVeOSR5.Dm//uMnz1TqUwW6q4L9HL8l3xBO'),
(8,  'Nicole Robles',      '09181112208', 'nicole.robles@example.com',   '1999-11-27', 'Regular', '2026-11-22', 'nicole.robles',   '$2b$10$JQmYQMjTQIfKOwJYu/eVeOSR5.Dm//uMnz1TqUwW6q4L9HL8l3xBO'),
(9,  'Daniel Pascual',     '09181112209', 'daniel.pascual@example.com',  '1993-02-14', 'Regular', '2026-11-25', 'daniel.pascual',  '$2b$10$JQmYQMjTQIfKOwJYu/eVeOSR5.Dm//uMnz1TqUwW6q4L9HL8l3xBO'),
(10, 'Sophia Valdez',      '09181112210', 'sophia.valdez@example.com',   '2001-05-05', 'Premium', '2026-11-29', 'sophia.valdez',   '$2b$10$JQmYQMjTQIfKOwJYu/eVeOSR5.Dm//uMnz1TqUwW6q4L9HL8l3xBO'),
(11, 'Miguel Herrera',     '09181112211', 'miguel.herrera@example.com',  '2005-08-21', 'Student', '2026-12-03', 'miguel.herrera',  '$2b$10$JQmYQMjTQIfKOwJYu/eVeOSR5.Dm//uMnz1TqUwW6q4L9HL8l3xBO'),
(12, 'Isabel Cortez',      '09181112212', 'isabel.cortez@example.com',   '1996-10-10', 'Regular', '2026-12-05', 'isabel.cortez',   '$2b$10$JQmYQMjTQIfKOwJYu/eVeOSR5.Dm//uMnz1TqUwW6q4L9HL8l3xBO');

INSERT INTO program (program_id, staff_id, program_name, description, price, duration_weeks, availability) VALUES
(1,  7,  'Monthly Gym Access',          'Unlimited use of the gym floor, cardio area and locker room for one month.',                 1500.00, 4,  'Available'),
(2,  2,  'Annual Membership',           'Twelve months of unlimited gym access plus one free fitness assessment every quarter.',     15000.00, 52, 'Available'),
(3,  7,  'Strength & Conditioning',     'Coach-led barbell and functional training, three sessions a week, for building strength.',   2500.00, 8,  'Available'),
(4,  9,  'HIIT Bootcamp',               'High-intensity interval circuits in small groups. Burns fat and builds endurance.',          1800.00, 4,  'Available'),
(5,  10, 'Yoga & Flexibility',          'Morning yoga classes focused on mobility, balance, breathing and recovery.',                 1200.00, 4,  'Available'),
(6,  8,  'Weight Loss Transformation',  'Twelve-week guided program with weekly weigh-ins, a meal guide and trainer check-ins.',       3500.00, 12, 'Available'),
(7,  8,  'Personal Training (8 Sessions)','Eight one-on-one sessions with a certified trainer and a personalized workout plan.',      4000.00, 4,  'Available'),
(8,  9,  'Boxing Fundamentals',         'Footwork, combinations, pad work and conditioning for beginners.',                           2000.00, 6,  'Available'),
(9,  10, 'Zumba Dance Fitness',         'Fun dance cardio classes three evenings a week.',                                             900.00, 4,  'Available'),
(10, 2,  'Student Monthly Pass',        'Discounted one-month gym access for students with a valid school ID.',                       1000.00, 4,  'Available'),
(11, 9,  'Spin Cycling Class',          'Indoor cycling sessions. Temporarily unavailable while the bikes are being replaced.',       1600.00, 4,  'Unavailable');

INSERT INTO orders (order_id, member_id, staff_id, order_date, total_amount, order_status) VALUES
(1,  1,  5,    '2026-11-02 09:15:00',  1500.00, 'Completed'),
(2,  2,  5,    '2026-11-03 10:40:00',  3700.00, 'Completed'),
(3,  3,  6,    '2026-11-05 16:05:00',  2000.00, 'Completed'),
(4,  4,  5,    '2026-11-08 08:30:00',  3500.00, 'Completed'),
(5,  5,  6,    '2026-11-12 18:20:00', 15000.00, 'Completed'),
(6,  6,  5,    '2026-11-18 07:50:00',  4000.00, 'Completed'),
(7,  7,  NULL, '2026-11-20 19:10:00',  1800.00, 'Pending'),
(8,  8,  6,    '2026-12-01 17:45:00',  2900.00, 'Processing'),
(9,  9,  4,    '2026-11-28 11:00:00',  1200.00, 'Cancelled'),
(10, 10, 5,    '2026-12-02 09:05:00',  3300.00, 'Completed'),
(11, 1,  NULL, '2026-12-04 20:30:00',  1800.00, 'Pending'),
(12, 11, 6,    '2026-12-05 15:25:00',  1000.00, 'Completed'),
(13, 3,  NULL, '2026-12-06 08:10:00',  4000.00, 'Pending');

INSERT INTO program_detail (order_id, program_id, quantity, subtotal) VALUES
(1,  1,  1,  1500.00),
(2,  3,  1,  2500.00),
(2,  5,  1,  1200.00),
(3,  10, 2,  2000.00),
(4,  6,  1,  3500.00),
(5,  2,  1, 15000.00),
(6,  7,  1,  4000.00),
(7,  4,  1,  1800.00),
(8,  8,  1,  2000.00),
(8,  9,  1,   900.00),
(9,  5,  1,  1200.00),
(10, 1,  1,  1500.00),
(10, 4,  1,  1800.00),
(11, 9,  2,  1800.00),
(12, 10, 1,  1000.00),
(13, 7,  1,  4000.00);

-- these inserts fire trg_payment_after_insert, which fills daily_sales_summary
INSERT INTO payment (order_id, member_id, payment_date, amount, payment_method, reference_number, payment_status, notes) VALUES
(1,  1,  '2026-11-02 09:20:00',  1500.00, 'Cash',      NULL,         'Paid', 'Paid at the front desk'),
(2,  2,  '2026-11-03 10:45:00',  3700.00, 'E-payment', 'GC-1001',    'Paid', 'GCash'),
(3,  3,  '2026-11-05 16:10:00',  2000.00, 'Cash',      NULL,         'Paid', NULL),
(4,  4,  '2026-11-08 08:35:00',  2000.00, 'Cash',      NULL,         'Paid', 'Down payment'),
(4,  4,  '2026-11-15 09:00:00',  1500.00, 'E-payment', 'GC-1002',    'Paid', 'Balance settled via GCash'),
(5,  5,  '2026-11-12 18:25:00', 15000.00, 'E-payment', 'MY-2001',    'Paid', 'Maya'),
(6,  6,  '2026-11-18 07:55:00',  4000.00, 'Cash',      NULL,         'Paid', NULL),
(8,  8,  '2026-12-01 17:50:00',  1000.00, 'Cash',      NULL,         'Paid', 'Partial payment'),
(10, 10, '2026-12-02 09:10:00',  3300.00, 'E-payment', 'GC-1003',    'Paid', 'GCash'),
(12, 11, '2026-12-05 15:30:00',  1000.00, 'Cash',      NULL,         'Paid', 'Student ID verified');

INSERT INTO progress_record (member_id, date_recorded, weight_kg, workout_duration_min, notes) VALUES
(1, '2026-11-02', 82.40, 45, 'First day, orientation and light cardio'),
(1, '2026-11-09', 81.70, 60, 'Full body circuit'),
(1, '2026-11-16', 81.10, 55, 'Added treadmill intervals'),
(1, '2026-11-23', 80.30, 70, 'Leg day, felt strong'),
(1, '2026-11-30', 79.80, 65, 'Upper body and core'),
(1, '2026-12-05', 79.20, 75, 'New personal best on deadlift'),
(2, '2026-11-03', 61.50, 50, 'Strength assessment'),
(2, '2026-11-10', 61.20, 60, 'Squat and yoga'),
(2, '2026-11-17', 60.80, 60, NULL),
(2, '2026-11-24', 60.40, 75, 'Increased squat weight'),
(2, '2026-12-01', 60.10, 70, 'Yoga recovery session'),
(3, '2026-11-05', 70.00, 40, 'Started student pass'),
(3, '2026-11-15', 70.60, 55, 'Bulking phase'),
(3, '2026-11-29', 71.30, 60, 'Bench press progress'),
(4, '2026-11-08', 74.80, 45, 'Weigh-in week 1'),
(4, '2026-11-15', 73.90, 50, 'Weigh-in week 2'),
(4, '2026-11-22', 73.10, 55, 'Weigh-in week 3'),
(4, '2026-11-29', 72.40, 60, 'Weigh-in week 4'),
(4, '2026-12-06', 71.90, 60, 'Weigh-in week 5'),
(5, '2026-11-12', 90.20, 60, 'Annual member onboarding'),
(5, '2026-11-26', 89.10, 80, 'Long cardio day'),
(6, '2026-11-18', 66.00, 60, 'PT session 1'),
(6, '2026-11-25', 65.40, 60, 'PT session 3'),
(6, '2026-12-02', 64.90, 60, 'PT session 5'),
(10,'2026-12-02', 55.30, 45, 'HIIT first class');

-- quick check after loading
SELECT 'staff' AS table_name, COUNT(*) AS row_count FROM staff
UNION ALL SELECT 'member', COUNT(*) FROM member
UNION ALL SELECT 'program', COUNT(*) FROM program
UNION ALL SELECT 'orders', COUNT(*) FROM orders
UNION ALL SELECT 'program_detail', COUNT(*) FROM program_detail
UNION ALL SELECT 'payment', COUNT(*) FROM payment
UNION ALL SELECT 'progress_record', COUNT(*) FROM progress_record
UNION ALL SELECT 'daily_sales_summary', COUNT(*) FROM daily_sales_summary;
