import * as XLSX from 'xlsx';
import * as fs from 'fs';

// --- Tipos base ---
type Day = 'Lunes' | 'Martes' | 'Miércoles' | 'Jueves' | 'Viernes';
type SlotType = 'CLASS' | 'GUARD' | 'MEETING' | 'BREAK_GUARD';

interface ScheduleSlot {
  day: Day;
  timeSlot: string;
  type: SlotType;
  subjects?: string[];
  groups?: string[];
  location?: string;
}

// Interfaz final lista para guardar en Base de Datos
interface TeacherData {
  fullName: string;       // Nombre original del horario
  normalizedName: string; // Nombre normalizado para búsquedas
  email: string;          // Email corporativo encontrado
  department: string | null;
  schedule: ScheduleSlot[];
}

interface EmailMapEntry {
    name: string;
    email: string;
    normalizedTokens: string[];
}

// Configuración
const FILE_HORARIOS = './Horarios.xlsx';
const FILE_EMAILS = './2526_correo_claustro.xlsx';
const RECREO_ROW_INDEX = 5; 

const days: Day[] = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes'];

// --- Utilidades de Texto y Normalización ---

function normalizeName(raw: string): string[] {
    return raw
        .toLowerCase()
        .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
        .replace(/\./g, " ")
        .replace(/,/g, " ")
        .replace(/-/g, " ")
        .replace(/\bmª\b/g, "maria")
        .replace(/\bma\b/g, "maria")
        .split(/\s+/)
        .filter(t => t.length > 0 && t !== 'de' && t !== 'del' && t !== 'la' && t !== 'y')
        .sort();
}

function areNamesMatching(tokensA: string[], tokensB: string[]): boolean {
    if (Math.abs(tokensA.length - tokensB.length) > 2) return false;
    if (JSON.stringify(tokensA) === JSON.stringify(tokensB)) return true;

    const setA = new Set(tokensA);
    const setB = new Set(tokensB);
    const intersection = new Set([...setA].filter(x => setB.has(x)));
    
    const minMatch = Math.min(setA.size, setB.size);
    // Coincidencia laxa: si coinciden la mayoría de los tokens
    return intersection.size === minMatch || (intersection.size >= 2 && intersection.size >= minMatch - 1);
}

// --- Utilidades Excel (Tu versión segura) ---

interface MergeRef {
  s: { r: number; c: number };
  e: { r: number; c: number };
}

function getCellString(sheet: XLSX.WorkSheet, r: number, c: number): string {
  const cell = sheet[XLSX.utils.encode_cell({ r, c })] as XLSX.CellObject | undefined;
  return cell?.v !== undefined && cell?.v !== null ? String(cell.v).trim() : '';
}

function isMerged(merges: MergeRef[], r: number, c: number): boolean {
  return merges.some(m => r >= m.s.r && r <= m.e.r && c >= m.s.c && c <= m.e.c);
}

// --- Carga de Emails ---

function loadEmailMap(): EmailMapEntry[] {
    console.log(`📧 Cargando emails desde ${FILE_EMAILS}...`);
    if (!fs.existsSync(FILE_EMAILS)) return [];

    const workbook = XLSX.readFile(FILE_EMAILS);
    const sheet = workbook.Sheets[workbook.SheetNames[0] || ''];
    if(!sheet) return [];

    const rows = XLSX.utils.sheet_to_json(sheet, { header: 1 }) as string[][];
    const emailEntries: EmailMapEntry[] = [];

    rows.forEach((row) => {
        // Asumiendo formato visualizado anteriormente: Col 1 nombre, Col 2 email
        const nameCell = row[1];
        const emailCell = row[2];

        if (nameCell && emailCell && String(emailCell).includes('@')) {
             emailEntries.push({
                 name: String(nameCell).trim(),
                 email: String(emailCell).trim(),
                 normalizedTokens: normalizeName(String(nameCell))
             });
        }
    });
    return emailEntries;
}

// --- Parser Principal ---

export function parseHorarios(): TeacherData[] {
  console.log('🚀 Iniciando proceso de importación y cruce de datos...');
  
  // 1. Cargar Mapa de Emails en memoria
  const emailDb = loadEmailMap();

  if (!fs.existsSync(FILE_HORARIOS)) throw new Error(`❌ Falta: ${FILE_HORARIOS}`);

  const workbook = XLSX.readFile(FILE_HORARIOS);
  const teachers: TeacherData[] = [];

  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) continue;

    const headerCell = (sheet['A1'] as XLSX.CellObject | undefined)?.v ?? '';
    const headerText = String(headerCell).trim();
    if (!headerText) continue;

    let fullName = headerText;
    let department: string | null = null;

    if (headerText.includes(' - ')) {
        const parts = headerText.split(' - ');
        fullName = (parts[0] ?? '').trim();
        department = parts[1] ? parts[1].trim() : null;
    }

    // CRUCE DE DATOS: Buscamos el email
    const teacherTokens = normalizeName(fullName);
    const match = emailDb.find(entry => areNamesMatching(teacherTokens, entry.normalizedTokens));
    const assignedEmail = match ? match.email : `no_email_${Date.now()}_${Math.floor(Math.random()*1000)}@iesfelixdeazara.com`;

    if (!match) console.warn(`⚠️ No email: ${fullName}`);

    const schedule: ScheduleSlot[] = [];
    const merges = (sheet['!merges'] as MergeRef[] | undefined) ?? [];

    for (let r = 2; r <= 9; r++) {
      const rawTime = getCellString(sheet, r, 0);
      const timeSlot = rawTime.replace(/\r?\n/g, '-');

      for (let c = 1; c <= 5; c++) {
        const day = days[c - 1];
        if (!day) continue;

        const cellContent = getCellString(sheet, r, c);
        
        // Lógica Recreo
        if (r === RECREO_ROW_INDEX) {
            if (!isMerged(merges, r, c) && cellContent.length > 0) {
                schedule.push({ day, timeSlot, type: 'BREAK_GUARD', location: 'Patio/Pasillo' });
            }
            continue;
        }

        if (!cellContent) continue;
        const upper = cellContent.toUpperCase();

        if (upper.includes('GUARDIA')) {
            schedule.push({ day, timeSlot, type: 'GUARD', location: 'Sala Guardia' });
            continue;
        }

        if (upper.startsWith('REUNIÓN') || upper.startsWith('REUNION')) {
             const lines = cellContent.split('\n').filter(Boolean);
             schedule.push({ day, timeSlot, type: 'MEETING', location: lines.slice(-1)[0] ?? '?' });
             continue;
        }

        const lines = cellContent.split('\n').map(l => l.trim()).filter(Boolean);
        if (lines.length > 0) {
            schedule.push({
                day, timeSlot, type: 'CLASS',
                subjects: lines[0]?.split(',').map(s=>s.trim()).filter(Boolean),
                groups: lines[1]?.split(',').map(g=>g.trim()).filter(Boolean),
                location: lines[2] ?? 'Desconocido'
            });
        }
      }
    }

    teachers.push({
        fullName,
        normalizedName: teacherTokens.join(' '),
        department,
        email: assignedEmail,
        schedule
    });
  }

  console.log(`✅ Procesados ${teachers.length} profesores.`);
  return teachers;
}

if (require.main === module) {
  void parseHorarios();
}