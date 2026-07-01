import { google } from 'googleapis';

const SPREADSHEET_ID = process.env.GOOGLE_SHEET_ID;

export interface User {
  user_id: string;
  email: string;
  password?: string;
  name: string;
  role: '학생' | '학부모' | '강사' | '원장';
  created_at: string;
}

export interface Academy {
  academy_id: string;
  name: string;
  target: string;
  category: string;
  lat: number;
  lng: number;
  homepage_url: string;
  is_premium: boolean;
}

export interface SelectionLog {
  log_id: string;
  user_id: string;
  academy_id: string;
  clicked_at: string;
}

// Get Google Sheets API client instance
function getSheetsClient() {
  const credentialsString = process.env.GOOGLE_SERVICE_ACCOUNT_KEY;
  if (!credentialsString) {
    throw new Error('GOOGLE_SERVICE_ACCOUNT_KEY is not defined in environment variables.');
  }

  let credentials;

  // 1. Try parsing credentialsString as a path to a JSON file (useful for local development)
  if (credentialsString.endsWith('.json')) {
    try {
      const fs = require('fs');
      const path = require('path');
      const filePath = path.isAbsolute(credentialsString)
        ? credentialsString
        : path.join(process.cwd(), credentialsString);
      
      if (fs.existsSync(filePath)) {
        const fileContent = fs.readFileSync(filePath, 'utf8');
        credentials = JSON.parse(fileContent);
      }
    } catch (err) {
      console.warn('Failed to read Google Service Account file, falling back to JSON parsing...', err);
    }
  }

  // 2. Fallback to direct JSON string parsing (standard Vercel env mapping)
  if (!credentials) {
    try {
      // Clean up string wrapping if quotes got passed weirdly in the env loader
      const cleanString = credentialsString.startsWith("'") && credentialsString.endsWith("'")
        ? credentialsString.slice(1, -1)
        : credentialsString;
      credentials = JSON.parse(cleanString);
    } catch (err) {
      throw new Error(`Failed to parse GOOGLE_SERVICE_ACCOUNT_KEY JSON string: ${(err as Error).message}. Check credentials layout.`);
    }
  }

  // Replace escaped newlines in private key if parsed directly from string
  const privateKey = credentials.private_key ? credentials.private_key.replace(/\\n/g, '\n') : '';

  const auth = new google.auth.JWT({
    email: credentials.client_email,
    key: privateKey,
    scopes: ['https://www.googleapis.com/auth/spreadsheets'],
  });

  return google.sheets({ version: 'v4', auth });
}

/**
 * Fetch all users from the Users sheet
 */
export async function getUsers(): Promise<User[]> {
  const sheets = getSheetsClient();
  try {
    const response = await sheets.spreadsheets.values.get({
      spreadsheetId: SPREADSHEET_ID,
      range: 'Users!A2:F', // Header is on row 1
    });

    const rows = response.data.values || [];
    return rows.map((row) => ({
      user_id: row[0] || '',
      email: row[1] || '',
      password: row[2] || '',
      name: row[3] || '',
      role: (row[4] as User['role']) || '학생',
      created_at: row[5] || '',
    }));
  } catch (error) {
    console.error('Error fetching users from Google Sheet:', error);
    throw new Error(`Google Sheets fetch failed: ${(error as Error).message}`);
  }
}

/**
 * Add a new user to the Users sheet
 */
export async function addUser(user: User): Promise<void> {
  const sheets = getSheetsClient();
  try {
    await sheets.spreadsheets.values.append({
      spreadsheetId: SPREADSHEET_ID,
      range: 'Users!A2:F',
      valueInputOption: 'USER_ENTERED',
      requestBody: {
        values: [
          [
            user.user_id,
            user.email,
            user.password || '',
            user.name,
            user.role,
            user.created_at,
          ],
        ],
      },
    });
  } catch (error) {
    console.error('Error adding user to Google Sheet:', error);
    throw new Error(`Google Sheets append failed: ${(error as Error).message}`);
  }
}

/**
 * Fetch all academies from the Academies sheet
 */
export async function getAcademies(): Promise<Academy[]> {
  const sheets = getSheetsClient();
  try {
    const response = await sheets.spreadsheets.values.get({
      spreadsheetId: SPREADSHEET_ID,
      range: 'Academies!A2:H',
    });

    const rows = response.data.values || [];
    return rows.map((row) => ({
      academy_id: row[0] || '',
      name: row[1] || '',
      target: row[2] || '',
      category: row[3] || '',
      lat: parseFloat(row[4] || '0'),
      lng: parseFloat(row[5] || '0'),
      homepage_url: row[6] || '',
      is_premium: String(row[7]).toUpperCase() === 'TRUE',
    }));
  } catch (error) {
    console.error('Error fetching academies from Google Sheet:', error);
    throw new Error(`Google Sheets fetch failed: ${(error as Error).message}`);
  }
}

/**
 * Add a selection log to the SelectionLogs sheet
 */
export async function addSelectionLog(log: SelectionLog): Promise<void> {
  const sheets = getSheetsClient();
  try {
    await sheets.spreadsheets.values.append({
      spreadsheetId: SPREADSHEET_ID,
      range: 'SelectionLogs!A2:D',
      valueInputOption: 'USER_ENTERED',
      requestBody: {
        values: [
          [
            log.log_id,
            log.user_id,
            log.academy_id,
            log.clicked_at,
          ],
        ],
      },
    });
  } catch (error) {
    console.error('Error adding selection log to Google Sheet:', error);
    throw new Error(`Google Sheets log append failed: ${(error as Error).message}`);
  }
}
