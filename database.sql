CREATE DATABASE IF NOT EXISTS glucose_care CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE glucose_care;

CREATE TABLE IF NOT EXISTS doctors (
  id INT AUTO_INCREMENT PRIMARY KEY,
  token VARCHAR(64) NOT NULL UNIQUE,
  full_name VARCHAR(150) NOT NULL,
  email VARCHAR(190) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  phone VARCHAR(40) DEFAULT '',
  whatsapp VARCHAR(40) DEFAULT '',
  specialization VARCHAR(150) DEFAULT 'باطنة وسكري',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS patients (
  id INT AUTO_INCREMENT PRIMARY KEY,
  doctor_id INT NOT NULL,
  token VARCHAR(64) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  access_code VARCHAR(40) DEFAULT NULL,
  full_name VARCHAR(150) NOT NULL,
  age INT NOT NULL DEFAULT 0,
  diabetes_type VARCHAR(80) NOT NULL DEFAULT 'النوع الثاني',
  activity_level VARCHAR(100) NOT NULL DEFAULT 'نشاط بدني متوسط',
  glucose_target_per_day TINYINT NOT NULL DEFAULT 1,
  glucose_schedule TEXT NULL,
  followup_status VARCHAR(20) NOT NULL DEFAULT 'open',
  last_reviewed_at DATETIME NULL,
  last_seen_at DATETIME NULL,
  deleted_at DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_patients_doctor FOREIGN KEY (doctor_id) REFERENCES doctors(id) ON DELETE CASCADE,
  INDEX idx_patients_doctor_deleted (doctor_id, deleted_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS glucose_readings (
  id INT AUTO_INCREMENT PRIMARY KEY,
  patient_id INT NOT NULL,
  value DECIMAL(7,2) NOT NULL,
  reading_type VARCHAR(80) NOT NULL DEFAULT 'قبل النوم',
  meal VARCHAR(150) NOT NULL DEFAULT 'غداء',
  scheduled_timing VARCHAR(40) DEFAULT NULL,
  reading_slot TINYINT NOT NULL DEFAULT 1,
  measured_at DATETIME NOT NULL,
  CONSTRAINT fk_readings_patient FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE,
  INDEX idx_readings_patient_date (patient_id, measured_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS exercise_logs (
  id INT AUTO_INCREMENT PRIMARY KEY,
  patient_id INT NOT NULL,
  activity_level VARCHAR(100) NOT NULL,
  minutes INT NOT NULL DEFAULT 0,
  activity_date DATE NOT NULL,
  CONSTRAINT fk_exercise_patient FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE,
  UNIQUE KEY unique_exercise_day (patient_id, activity_date)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS medications (
  id INT AUTO_INCREMENT PRIMARY KEY,
  patient_id INT NOT NULL,
  medication_name VARCHAR(150) NOT NULL,
  dose VARCHAR(150) NOT NULL DEFAULT '',
  dose_amount DECIMAL(8,2) NULL,
  dose_unit VARCHAR(30) DEFAULT 'جرعة',
  dose_timings TEXT NULL,
  frequency_per_day TINYINT NOT NULL DEFAULT 1,
  meal_timing VARCHAR(40) NOT NULL DEFAULT 'لا يوجد',
  patient_start_time TIME NULL,
  active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_medications_patient FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS medication_logs (
  id INT AUTO_INCREMENT PRIMARY KEY,
  medication_id INT NOT NULL,
  patient_id INT NOT NULL,
  status ENUM('taken','missed') NOT NULL,
  dose_index TINYINT NOT NULL DEFAULT 1,
  meal_text VARCHAR(200) DEFAULT '',
  logged_date DATE NOT NULL,
  logged_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_medlogs_medication FOREIGN KEY (medication_id) REFERENCES medications(id) ON DELETE CASCADE,
  CONSTRAINT fk_medlogs_patient FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE,
  UNIQUE KEY unique_medication_dose_day (medication_id, logged_date, dose_index)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS doctor_notes (
  id INT AUTO_INCREMENT PRIMARY KEY,
  patient_id INT NOT NULL,
  note_text TEXT NOT NULL,
  created_at DATETIME NOT NULL,
  CONSTRAINT fk_notes_patient FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE
) ENGINE=InnoDB;
