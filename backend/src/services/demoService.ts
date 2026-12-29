import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { createSupabaseAuthClient, getSupabaseClient } from '../config/db';
import { env } from '../config/env';
import {
  ClaimStatus,
  FoundItemStatus,
  Json,
  LostItemStatus,
  MatchSource,
  MatchStatus,
  ProfileRow,
  UserRole,
} from '../models/database.types';
import { ApiError } from '../utils/ApiError';
import { logger } from '../utils/logger';
import { mapPostgresError, mapSupabaseAuthError } from '../utils/supabaseErrors';
import { isValidUserRole } from '../utils/validation';
import { recordAuditLog } from './auditService';
import {
  getPreferredLocation,
  loadGeoMetadataMap,
  persistItemGeoSidecar,
  savePreferredLocation,
} from './locationService';
import { listNotificationsForUser, notifyUser } from './notificationService';
import { FOUND_ITEM_BUCKET, LOST_ITEM_BUCKET, ensurePrivateBucket } from './storageService';

export interface DemoAccountSpec {
  role: UserRole;
  email: string;
  fullName: string;
  phone: string;
  department: string;
}

export const DEMO_ACCOUNT_SPECS: Record<UserRole, DemoAccountSpec> = {
  USER: {
    role: 'USER',
    email: 'demo.user@demo.example.com',
    fullName: 'Demo User',
    phone: '+1 555 019 0001',
    department: 'Campus Member (Demo)',
  },
  STAFF: {
    role: 'STAFF',
    email: 'demo.staff@demo.example.com',
    fullName: 'Demo Staff',
    phone: '+1 555 019 0002',
    department: 'Custody Operations (Demo)',
  },
  ADMIN: {
    role: 'ADMIN',
    email: 'demo.admin@demo.example.com',
    fullName: 'Demo Admin',
    phone: '+1 555 019 0003',
    department: 'System Governance (Demo)',
  },
};

export const DEMO_EMAILS = Object.values(DEMO_ACCOUNT_SPECS).map((s) => s.email);
const DEMO_EMAIL_SET = new Set(DEMO_EMAILS);
const DEMO_PHOTO_DIR = path.resolve(__dirname, '../../assets/demo-photos');
const demoPhotoCache = new Map<string, Buffer>();

const loadDemoPhotoBytes = (fileName: string): Buffer => {
  const cached = demoPhotoCache.get(fileName);
  if (cached) return cached;
  const fullPath = path.join(DEMO_PHOTO_DIR, fileName);
  if (!fs.existsSync(fullPath)) {
    throw new Error(`Missing verified demo photo asset: ${fullPath}`);
  }
  const bytes = fs.readFileSync(fullPath);
  demoPhotoCache.set(fileName, bytes);
  return bytes;
};

interface TamilNaduDemoCitySeed {
  codeSuffix: string;
  city: string;
  area: string;
  landmark: string;
  pincode: string;
  lat: number;
  lng: number;
  lostTitle: string;
  lostCategory: string;
  lostBrand: string;
  lostColor: string;
  lostDesc: string;
  lostPhotoFile: string;
  foundTitle: string;
  foundCategory: string;
  foundBrand: string;
  foundColor: string;
  foundDesc: string;
  foundPhotoFile: string;
  vaultCode: 'DEMO-VAULT-A' | 'DEMO-DESK-1';
  hoursOffset: number;
}

const TAMIL_NADU_DEMO_SEEDS: readonly TamilNaduDemoCitySeed[] = [
  {
    codeSuffix: '01',
    city: 'Salem',
    area: 'Fairlands',
    landmark: 'Near Salem New Bus Stand',
    pincode: '636016',
    lat: 11.6643,
    lng: 78.146,
    lostTitle: 'Salem Steel-Trim Smart Watch (Demo)',
    lostCategory: 'Jewelry & Watches',
    lostBrand: 'Garmin',
    lostColor: 'Graphite Black',
    lostDesc: 'Sample demo GPS fitness watch misplaced near Fairlands bus terminus stand.',
    lostPhotoFile: 'demo-smartwatch.jpg',
    foundTitle: 'Salem Fairlands Leather Folio Wallet (Demo)',
    foundCategory: 'Wallet & IDs',
    foundBrand: 'Hidesign',
    foundColor: 'Chestnut Brown',
    foundDesc: 'Sample demo leather wallet turned in at Fairlands security cabin (without private ID).',
    foundPhotoFile: 'wallets-and-purses.jpg',
    vaultCode: 'DEMO-DESK-1',
    hoursOffset: 24,
  },
  {
    codeSuffix: '02',
    city: 'Chennai',
    area: 'T. Nagar',
    landmark: 'Panagal Park Bus Stop',
    pincode: '600017',
    lat: 13.0418,
    lng: 80.2341,
    lostTitle: 'Chennai Wireless Earbuds Case (Demo)',
    lostCategory: 'Electronics',
    lostBrand: 'Sony',
    lostColor: 'Silver',
    lostDesc: 'Sample demo charging case lost along Usman Road T. Nagar pedestrian stretch.',
    lostPhotoFile: 'earphones-and-headphones.jpg',
    foundTitle: 'Chennai Maroon Laptop Daypack (Demo)',
    foundCategory: 'Bags & Luggage',
    foundBrand: 'Wildcraft',
    foundColor: 'Maroon',
    foundDesc: 'Sample demo padded daypack found near T. Nagar ticket counter.',
    foundPhotoFile: 'bags-and-backpacks.jpg',
    vaultCode: 'DEMO-VAULT-A',
    hoursOffset: 28,
  },
  {
    codeSuffix: '03',
    city: 'Coimbatore',
    area: 'RS Puram',
    landmark: 'DB Road Botanical Corner',
    pincode: '641002',
    lat: 11.0086,
    lng: 76.95,
    lostTitle: 'Coimbatore Aluminium Drawing Roll (Demo)',
    lostCategory: 'Documents',
    lostBrand: 'Camlin',
    lostColor: 'Silver',
    lostDesc: 'Sample demo architecture roll misplaced outside RS Puram stationery plaza.',
    lostPhotoFile: 'demo-drawing-roll.jpg',
    foundTitle: 'Coimbatore Polarization Sunglasses (Demo)',
    foundCategory: 'Clothing & Eyewear',
    foundBrand: 'Ray-Ban',
    foundColor: 'Matte Black',
    foundDesc: 'Sample demo eyewear case turned in at RS Puram community booth.',
    foundPhotoFile: 'demo-sunglasses.jpg',
    vaultCode: 'DEMO-DESK-1',
    hoursOffset: 34,
  },
  {
    codeSuffix: '04',
    city: 'Madurai',
    area: 'KK Nagar',
    landmark: 'Near Anna Bus Stand',
    pincode: '625020',
    lat: 9.9391,
    lng: 78.1422,
    lostTitle: 'Madurai Blue Hardcover Organizer (Demo)',
    lostCategory: 'Documents',
    lostBrand: 'Classmate',
    lostColor: 'Royal Blue',
    lostDesc: 'Sample demo zip organizer lost near KK Nagar transit waiting bench.',
    lostPhotoFile: 'books-and-notebooks.jpg',
    foundTitle: 'Madurai Brass Two-Wheeler Keyset (Demo)',
    foundCategory: 'Keys & Access Cards',
    foundBrand: 'TVS',
    foundColor: 'Brass & Black',
    foundDesc: 'Sample demo keyset with green lanyard found outside Anna Bus Stand gate.',
    foundPhotoFile: 'demo-motorcycle-keys.jpg',
    vaultCode: 'DEMO-VAULT-A',
    hoursOffset: 40,
  },
  {
    codeSuffix: '05',
    city: 'Trichy',
    area: 'Thillai Nagar',
    landmark: 'Chatram Bus Stand Cross',
    pincode: '620018',
    lat: 10.824,
    lng: 78.6857,
    lostTitle: 'Trichy Graphing Calculator (Demo)',
    lostCategory: 'Electronics',
    lostBrand: 'Casio',
    lostColor: 'Dark Gray',
    lostDesc: 'Sample demo scientific calculator forgotten on Thillai Nagar library desk.',
    lostPhotoFile: 'electronic-accessories.jpg',
    foundTitle: 'Trichy Canvas Messanger Bag (Demo)',
    foundCategory: 'Bags & Luggage',
    foundBrand: 'Skybags',
    foundColor: 'Olive Green',
    foundDesc: 'Sample demo olive satchel logged near Thillai Nagar 5th Cross kiosk.',
    foundPhotoFile: 'demo-messenger-bag.jpg',
    vaultCode: 'DEMO-DESK-1',
    hoursOffset: 46,
  },
  {
    codeSuffix: '06',
    city: 'Erode',
    area: 'Perundurai Road',
    landmark: 'Erode Central Bus Terminus',
    pincode: '638011',
    lat: 11.341,
    lng: 77.7172,
    lostTitle: 'Erode Insulated Steel Bottle (Demo)',
    lostCategory: 'Other',
    lostBrand: 'Milton',
    lostColor: 'Slate Gray',
    lostDesc: 'Sample demo thermosteel flask left near Perundurai Road shuttle stop.',
    lostPhotoFile: 'demo-steel-bottle.jpg',
    foundTitle: 'Erode Compact Power Bank 10000mAh (Demo)',
    foundCategory: 'Electronics',
    foundBrand: 'Anker',
    foundColor: 'Charcoal',
    foundDesc: 'Sample demo portable charger turned in from Perundurai Road booth.',
    foundPhotoFile: 'power-banks.jpg',
    vaultCode: 'DEMO-VAULT-A',
    hoursOffset: 54,
  },
  {
    codeSuffix: '07',
    city: 'Karur',
    area: 'Kovai Main Road',
    landmark: 'Karur Railway Junction',
    pincode: '639001',
    lat: 10.9601,
    lng: 78.0766,
    lostTitle: 'Karur Tan Leather Card Sleeve (Demo)',
    lostCategory: 'Wallet & IDs',
    lostBrand: 'Da Milano',
    lostColor: 'Tan',
    lostDesc: 'Sample demo slim card sleeve misplaced near Karur Railway Station platform gate.',
    lostPhotoFile: 'demo-card-sleeve.jpg',
    foundTitle: 'Karur Silver Analog Wristwatch (Demo)',
    foundCategory: 'Jewelry & Watches',
    foundBrand: 'Titan',
    foundColor: 'Silver',
    foundDesc: 'Sample demo stainless wrist watch turned in at Karur Junction help counter.',
    foundPhotoFile: 'watches.jpg',
    vaultCode: 'DEMO-DESK-1',
    hoursOffset: 62,
  },
  {
    codeSuffix: '08',
    city: 'Namakkal',
    area: 'Salem Main Road',
    landmark: 'Namakkal Rockfort Park Gate',
    pincode: '637001',
    lat: 11.2189,
    lng: 78.1674,
    lostTitle: 'Namakkal Tortoiseshell Reading Glasses (Demo)',
    lostCategory: 'Clothing & Eyewear',
    lostBrand: 'Lenskart',
    lostColor: 'Amber Brown',
    lostDesc: 'Sample demo spectacle case lost at Rockfort Park walkway.',
    lostPhotoFile: 'demo-reading-glasses.jpg',
    foundTitle: 'Namakkal RFID Smart Access Badge Holder (Demo)',
    foundCategory: 'Keys & Access Cards',
    foundBrand: 'Generic',
    foundColor: 'Red & White',
    foundDesc: 'Sample demo unlabelled access pouch recovered outside Namakkal park gate.',
    foundPhotoFile: 'id-cards.jpg',
    vaultCode: 'DEMO-VAULT-A',
    hoursOffset: 70,
  },
  {
    codeSuffix: '09',
    city: 'Tiruppur',
    area: 'Avinashi Road',
    landmark: 'Tiruppur Central Railway Entrance',
    pincode: '641602',
    lat: 11.1085,
    lng: 77.3411,
    lostTitle: 'Tiruppur Padded Camera Pouch (Demo)',
    lostCategory: 'Electronics',
    lostBrand: 'Lowepro',
    lostColor: 'Black',
    lostDesc: 'Sample demo compact camera pouch lost along Avinashi Road bus bay.',
    lostPhotoFile: 'demo-camera-pouch.jpg',
    foundTitle: 'Tiruppur Navy Foldable Umbrella & Sleeve (Demo)',
    foundCategory: 'Other',
    foundBrand: 'Popy',
    foundColor: 'Navy Blue',
    foundDesc: 'Sample demo compact umbrella turned in at Tiruppur Junction kiosk.',
    foundPhotoFile: 'umbrellas.jpg',
    vaultCode: 'DEMO-DESK-1',
    hoursOffset: 78,
  },
  {
    codeSuffix: '10',
    city: 'Vellore',
    area: 'Katpadi',
    landmark: 'Katpadi Junction East Gate',
    pincode: '632014',
    lat: 12.9692,
    lng: 79.1559,
    lostTitle: 'Vellore Aluminum Laptop Stand & Sleeve (Demo)',
    lostCategory: 'Electronics',
    lostBrand: 'Portronics',
    lostColor: 'Silver',
    lostDesc: 'Sample demo folding stand left at Katpadi study cafe table.',
    lostPhotoFile: 'demo-laptop-sleeve.jpg',
    foundTitle: 'Vellore Graphite Backpack with Key Fob (Demo)',
    foundCategory: 'Bags & Luggage',
    foundBrand: 'American Tourister',
    foundColor: 'Charcoal Gray',
    foundDesc: 'Sample demo campus rucksack found outside Katpadi East Gate.',
    foundPhotoFile: 'demo-graphite-backpack.jpg',
    vaultCode: 'DEMO-VAULT-A',
    hoursOffset: 86,
  },
  {
    codeSuffix: '11',
    city: 'Tirunelveli',
    area: 'Palayamkottai',
    landmark: 'VOC Ground Sports Pavilion',
    pincode: '627002',
    lat: 8.7243,
    lng: 77.7376,
    lostTitle: 'Tirunelveli Black Car Key Fob (Demo)',
    lostCategory: 'Keys & Access Cards',
    lostBrand: 'Hyundai',
    lostColor: 'Matte Black',
    lostDesc: 'Sample demo silicone-cased key fob misplaced near VOC Ground track.',
    lostPhotoFile: 'demo-car-key-fob.jpg',
    foundTitle: 'Tirunelveli Clear Waterproof Folder (Demo)',
    foundCategory: 'Documents',
    foundBrand: 'Solo',
    foundColor: 'Smoke Black',
    foundDesc: 'Sample demo zippered document wallet turned in at Palayamkottai pavilion.',
    foundPhotoFile: 'documents-and-certificates.jpg',
    vaultCode: 'DEMO-DESK-1',
    hoursOffset: 94,
  },
];

export const isDemoEmail = (email: string | null | undefined): boolean => {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  return DEMO_EMAIL_SET.has(normalized) || normalized.endsWith('@demo.example.com');
};

export const isDemoActor = (profile: Pick<ProfileRow, 'email'> | null | undefined): boolean =>
  isDemoEmail(profile?.email);

export const isDemoStorageCode = (code: string | null | undefined): boolean =>
  Boolean(code && code.trim().toUpperCase().startsWith('DEMO-'));

const getDemoDerivedPassword = (role: UserRole): string => {
  const signingKey = env.supabaseSecretKey || env.jwtSecret || 'smart-lost-found-demo-key';
  const digest = crypto
    .createHmac('sha256', signingKey)
    .update(`smart-lost-found:demo:v1:${role}`)
    .digest('base64url');
  return `Dm!${digest.slice(0, 22)}9a`;
};

let cachedDemoIds: {
  byRole: Record<UserRole, string>;
  ids: string[];
  idSet: Set<string>;
} | null = null;

export const getDemoProfileScope = async (): Promise<{
  byRole: Partial<Record<UserRole, string>>;
  ids: string[];
  idSet: Set<string>;
}> => {
  if (cachedDemoIds && cachedDemoIds.ids.length === 3) {
    return cachedDemoIds;
  }

  const adminClient = getSupabaseClient();
  const { data, error } = await adminClient
    .from('profiles')
    .select('id, email, role')
    .in('email', DEMO_EMAILS);

  if (error || !data) {
    return { byRole: {}, ids: [], idSet: new Set() };
  }

  const byRole: Partial<Record<UserRole, string>> = {};
  const ids: string[] = [];
  for (const row of data) {
    ids.push(row.id);
    if (isValidUserRole(row.role)) {
      byRole[row.role] = row.id;
    }
  }

  if (ids.length === 3 && byRole.USER && byRole.STAFF && byRole.ADMIN) {
    cachedDemoIds = {
      byRole: byRole as Record<UserRole, string>,
      ids,
      idSet: new Set(ids),
    };
  }

  return { byRole, ids, idSet: new Set(ids) };
};

export const ensureDemoAccountsProvisioned = async (): Promise<
  Record<UserRole, ProfileRow>
> => {
  const adminClient = getSupabaseClient();
  const profiles: Partial<Record<UserRole, ProfileRow>> = {};

  const { data: existingAuthPage } = await adminClient.auth.admin.listUsers({
    page: 1,
    perPage: 100,
  });
  const authByEmail = new Map(
    (existingAuthPage?.users ?? [])
      .filter((u) => u.email)
      .map((u) => [u.email!.toLowerCase(), u]),
  );

  for (const spec of Object.values(DEMO_ACCOUNT_SPECS)) {
    const password = getDemoDerivedPassword(spec.role);
    let authUser = authByEmail.get(spec.email);

    if (!authUser) {
      const { data: createdAuth, error: createErr } =
        await adminClient.auth.admin.createUser({
          email: spec.email,
          password,
          email_confirm: true,
          app_metadata: { is_demo: true, demo_role: spec.role },
          user_metadata: { full_name: spec.fullName, phone: spec.phone, is_demo: true },
        });
      if (createErr || !createdAuth.user) {
        throw mapSupabaseAuthError(
          createErr ?? new Error(`Failed to create demo user ${spec.email}.`),
        );
      }
      authUser = createdAuth.user;
    } else if (!authUser.email_confirmed_at || !authUser.app_metadata?.is_demo) {
      await adminClient.auth.admin.updateUserById(authUser.id, {
        email_confirm: true,
        app_metadata: { is_demo: true, demo_role: spec.role },
      });
    }

    const { data: profileRow, error: profErr } = await adminClient
      .from('profiles')
      .upsert({
        id: authUser.id,
        email: spec.email,
        full_name: spec.fullName,
        phone: spec.phone,
        department: spec.department,
        role: spec.role,
        is_active: true,
      })
      .select('*')
      .single();

    if (profErr || !profileRow) {
      throw mapPostgresError(profErr, `Failed to synchronize demo profile ${spec.email}.`);
    }

    profiles[spec.role] = profileRow as ProfileRow;
  }

  cachedDemoIds = {
    byRole: {
      USER: profiles.USER!.id,
      STAFF: profiles.STAFF!.id,
      ADMIN: profiles.ADMIN!.id,
    },
    ids: [profiles.USER!.id, profiles.STAFF!.id, profiles.ADMIN!.id],
    idSet: new Set([profiles.USER!.id, profiles.STAFF!.id, profiles.ADMIN!.id]),
  };

  return profiles as Record<UserRole, ProfileRow>;
};

const ensureDemoPhotoUploaded = async (
  bucket: string,
  objectPath: string,
  photoFileName: string,
): Promise<string> => {
  await ensurePrivateBucket(bucket);
  const adminClient = getSupabaseClient();
  const bytes = loadDemoPhotoBytes(photoFileName);
  const { error } = await adminClient.storage
    .from(bucket)
    .upload(objectPath, bytes, {
      contentType: 'image/jpeg',
      upsert: false,
    });
  if (error && !error.message.toLowerCase().includes('already exists')) {
    logger.warn(`Demo storage seed skipped (${bucket}/${objectPath}): ${error.message}`);
  }
  return objectPath;
};

const needsRealDemoPhotoUpgrade = (urls: string[] | null | undefined, expectedJpgPath: string): boolean => {
  if (!urls || urls.length === 0) return true;
  if (urls[0] === expectedJpgPath) return false;
  return urls.some((u) => u.endsWith('.png'));
};

export const ensureDemoSandboxData = async (): Promise<void> => {
  const profiles = await ensureDemoAccountsProvisioned();
  const adminClient = getSupabaseClient();

  const demoUserId = profiles.USER.id;
  const demoStaffId = profiles.STAFF.id;
  const demoAdminId = profiles.ADMIN.id;

  // 1. Demo storage locations (isolated DEMO-* codes)
  const locationSpecs = [
    {
      code: 'DEMO-VAULT-A',
      name: 'Demo Security Vault A',
      building: 'Demo Administration Hall',
      floor_or_zone: 'Ground Floor · Custody Wing',
      description: 'Dedicated demo sandbox custody vault for electronics and valuables.',
      capacity: 40,
      is_active: true,
      managed_by: demoAdminId,
    },
    {
      code: 'DEMO-DESK-1',
      name: 'Demo Central Library Locker',
      building: 'Demo Main Library',
      floor_or_zone: 'Lobby Front Desk',
      description: 'Demo sandbox intake desk locker.',
      capacity: 25,
      is_active: true,
      managed_by: demoAdminId,
    },
  ];

  const locationIds: Record<string, string> = {};
  for (const loc of locationSpecs) {
    const { data: existingLoc } = await adminClient
      .from('storage_locations')
      .select('id, code')
      .eq('code', loc.code)
      .maybeSingle();

    if (existingLoc) {
      locationIds[loc.code] = existingLoc.id;
    } else {
      const { data: insertedLoc, error: locErr } = await adminClient
        .from('storage_locations')
        .insert(loc)
        .select('id')
        .single();
      if (locErr || !insertedLoc) {
        throw mapPostgresError(locErr, `Failed seeding demo location ${loc.code}`);
      }
      locationIds[loc.code] = insertedLoc.id;
    }
  }

  // 2. Demo Lost Items (owned solely by demoUserId)
  const now = Date.now();
  const hoursAgo = (h: number) => new Date(now - h * 3600 * 1000).toISOString();

  const lostSpecs: Array<{
    reporter_id: string;
    reference_code: string;
    title: string;
    description: string;
    category: string;
    brand: string;
    color: string;
    distinctive_features: string;
    lost_location: string;
    lost_at: string;
    image_path: string;
    photo_file: string;
    status: LostItemStatus;
  }> = [
    {
      reporter_id: demoUserId,
      reference_code: 'LST-DEMO-001',
      title: 'Lenovo ThinkPad X1 Carbon Laptop (Demo)',
      description: '14-inch business ultrabook left inside gray neoprene sleeve with USB-C charger.',
      category: 'Electronics',
      brand: 'Lenovo',
      color: 'Matte Black',
      distinctive_features: 'Asset decal DEMO-941 on bottom shell and small cyan sticker near webcam.',
      lost_location: 'Demo Engineering Atrium Study Table',
      lost_at: hoursAgo(6),
      image_path: `lost-items/${demoUserId}/LST-DEMO-001.jpg`,
      photo_file: 'demo-laptop-ultrabook.jpg',
      status: 'MATCHED',
    },
    {
      reporter_id: demoUserId,
      reference_code: 'LST-DEMO-002',
      title: 'Cobalt Hydro Flask 32oz Bottle (Demo)',
      description: 'Wide-mouth insulated stainless bottle with black loop cap.',
      category: 'Other',
      brand: 'Hydro Flask',
      color: 'Cobalt Blue',
      distinctive_features: 'Small dent near base rim.',
      lost_location: 'Demo Sports Complex Bleachers',
      lost_at: hoursAgo(12),
      image_path: `lost-items/${demoUserId}/LST-DEMO-002.jpg`,
      photo_file: 'demo-steel-bottle.jpg',
      status: 'OPEN',
    },
    {
      reporter_id: demoUserId,
      reference_code: 'LST-DEMO-003',
      title: 'Oakley Eyewear in Hard Case (Demo)',
      description: 'Prescription eyewear inside zippered matte black Oakley case.',
      category: 'Clothing & Eyewear',
      brand: 'Oakley',
      color: 'Tortoiseshell',
      distinctive_features: 'Microfiber cleaning cloth monogrammed DU.',
      lost_location: 'Demo Student Union Terrace',
      lost_at: hoursAgo(72),
      image_path: `lost-items/${demoUserId}/LST-DEMO-003.jpg`,
      photo_file: 'eyeglasses.jpg',
      status: 'RECOVERED',
    },
  ];

  const lostIds: Record<string, string> = {};
  for (const spec of lostSpecs) {
    const { image_path, photo_file, ...li } = spec;
    const { data: existingLi } = await adminClient
      .from('lost_items')
      .select('id, image_urls')
      .eq('reference_code', li.reference_code)
      .maybeSingle();

    if (existingLi) {
      lostIds[li.reference_code] = existingLi.id;
      if (needsRealDemoPhotoUpgrade(existingLi.image_urls, image_path)) {
        const uploadedPath = await ensureDemoPhotoUploaded(LOST_ITEM_BUCKET, image_path, photo_file);
        await adminClient
          .from('lost_items')
          .update({ image_urls: [uploadedPath] })
          .eq('id', existingLi.id);
      }
    } else {
      const uploadedPath = await ensureDemoPhotoUploaded(LOST_ITEM_BUCKET, image_path, photo_file);
      const { data: insLi, error: liErr } = await adminClient
        .from('lost_items')
        .insert({ ...li, image_urls: [uploadedPath] })
        .select('id')
        .single();
      if (liErr || !insLi) {
        throw mapPostgresError(liErr, `Failed seeding demo lost item ${li.reference_code}`);
      }
      lostIds[li.reference_code] = insLi.id;
    }
  }

  // 3. Demo Found Items (logged solely by demoStaffId in DEMO-* locations)
  const foundSpecs: Array<{
    logged_by: string;
    storage_location_id: string;
    reference_code: string;
    qr_token: string;
    title: string;
    description: string;
    category: string;
    brand: string;
    color: string;
    distinctive_features: string;
    found_location: string;
    found_at: string;
    image_path: string;
    photo_file: string;
    finder_name: string;
    finder_contact: string;
    status: FoundItemStatus;
  }> = [
    {
      logged_by: demoStaffId,
      storage_location_id: locationIds['DEMO-VAULT-A'],
      reference_code: 'FND-DEMO-001',
      qr_token: '00000000-0000-4000-8000-00000000d001',
      title: 'Lenovo ThinkPad X1 Carbon Ultrabook (Demo)',
      description: 'Found black 14-inch ThinkPad inside neoprene sleeve on engineering atrium table.',
      category: 'Electronics',
      brand: 'Lenovo',
      color: 'Matte Black',
      distinctive_features: 'Asset decal DEMO-941 underneath.',
      found_location: 'Demo Engineering Atrium Desk 3',
      found_at: hoursAgo(4),
      image_path: 'found-items/FND-DEMO-001.jpg',
      photo_file: 'laptops-and-tablets.jpg',
      finder_name: 'Demo Patrol Officer',
      finder_contact: 'demo-desk@demo.example.com',
      status: 'MATCHED',
    },
    {
      logged_by: demoStaffId,
      storage_location_id: locationIds['DEMO-DESK-1'],
      reference_code: 'FND-DEMO-002',
      qr_token: '00000000-0000-4000-8000-00000000d002',
      title: 'Cobalt Blue Insulated Bottle (Demo)',
      description: 'Blue 32oz Hydro Flask bottle turned in from sports pavilion.',
      category: 'Other',
      brand: 'Hydro Flask',
      color: 'Cobalt Blue',
      distinctive_features: 'Minor scuff on lower edge.',
      found_location: 'Demo Sports Complex Section B',
      found_at: hoursAgo(9),
      image_path: 'found-items/FND-DEMO-002.jpg',
      photo_file: 'water-bottles.jpg',
      finder_name: 'Demo Venue Attendant',
      finder_contact: 'ext-002',
      status: 'AVAILABLE',
    },
    {
      logged_by: demoStaffId,
      storage_location_id: locationIds['DEMO-DESK-1'],
      reference_code: 'FND-DEMO-003',
      qr_token: '00000000-0000-4000-8000-00000000d003',
      title: 'Oakley Tortoiseshell Glasses Case (Demo)',
      description: 'Eyewear recovered from Student Union seating area.',
      category: 'Clothing & Eyewear',
      brand: 'Oakley',
      color: 'Tortoiseshell',
      distinctive_features: 'Cloth marked DU inside case.',
      found_location: 'Demo Student Union Cafe Terrace',
      found_at: hoursAgo(65),
      image_path: 'found-items/FND-DEMO-003.jpg',
      photo_file: 'demo-reading-glasses.jpg',
      finder_name: 'Demo Union Desk',
      finder_contact: 'ext-003',
      status: 'RETURNED',
    },
    {
      logged_by: demoStaffId,
      storage_location_id: locationIds['DEMO-VAULT-A'],
      reference_code: 'FND-DEMO-004',
      qr_token: '00000000-0000-4000-8000-00000000d004',
      title: 'Silver Lab Keychain & Brass Tag (Demo)',
      description: 'Keyring with two brushed silver keys and stamped brass fob.',
      category: 'Keys & Access Cards',
      brand: 'Schlage',
      color: 'Silver',
      distinctive_features: 'Stamped number 408 on back of fob.',
      found_location: 'Demo Science Courtyard Bench',
      found_at: hoursAgo(20),
      image_path: 'found-items/FND-DEMO-004.jpg',
      photo_file: 'keys-and-keychains.jpg',
      finder_name: 'Demo Campus Guide',
      finder_contact: 'ext-004',
      status: 'CLAIMED',
    },
  ];

  const foundIds: Record<string, string> = {};
  for (const spec of foundSpecs) {
    const { image_path, photo_file, ...fi } = spec;
    const { data: existingFi } = await adminClient
      .from('found_items')
      .select('id, image_urls')
      .eq('reference_code', fi.reference_code)
      .maybeSingle();

    if (existingFi) {
      foundIds[fi.reference_code] = existingFi.id;
      if (needsRealDemoPhotoUpgrade(existingFi.image_urls, image_path)) {
        const uploadedPath = await ensureDemoPhotoUploaded(FOUND_ITEM_BUCKET, image_path, photo_file);
        await adminClient
          .from('found_items')
          .update({ image_urls: [uploadedPath] })
          .eq('id', existingFi.id);
      }
    } else {
      const uploadedPath = await ensureDemoPhotoUploaded(FOUND_ITEM_BUCKET, image_path, photo_file);
      const { data: insFi, error: fiErr } = await adminClient
        .from('found_items')
        .insert({ ...fi, image_urls: [uploadedPath] })
        .select('id')
        .single();
      if (fiErr || !insFi) {
        throw mapPostgresError(fiErr, `Failed seeding demo found item ${fi.reference_code}`);
      }
      foundIds[fi.reference_code] = insFi.id;
    }
  }

  // 4. Demo Matches
  const matchSpecs: Array<{
    lost_item_id: string;
    found_item_id: string;
    similarity_score: number;
    match_source: MatchSource;
    status: MatchStatus;
    reviewed_by: string | null;
    reviewed_at: string | null;
    review_notes: string | null;
    match_reasons: Json;
  }> = [
    {
      lost_item_id: lostIds['LST-DEMO-001'],
      found_item_id: foundIds['FND-DEMO-001'],
      similarity_score: 0.915,
      match_source: 'RULE_BASED',
      status: 'CONFIRMED',
      reviewed_by: demoStaffId,
      reviewed_at: hoursAgo(3),
      review_notes: 'Demo match confirmed: Lenovo brand, Matte Black finish, and Engineering Atrium match.',
      match_reasons: {
        weightsConfigured: { image: 0.35, text: 0.3, location: 0.2, time: 0.1, category: 0.05 },
        signals: {
          image: { available: false, weight: 0.35, score: null, note: 'Image AI service not configured' },
          text: { available: true, weight: 0.3, score: 0.92, matchedTerms: ['lenovo', 'thinkpad', 'carbon', 'sleeve'] },
          location: { available: true, weight: 0.2, score: 0.88 },
          time: { available: true, weight: 0.1, score: 1.0 },
          category: { available: true, weight: 0.05, score: 1.0 },
        },
        reasons: [
          'Same category (Electronics)',
          'Matched descriptors: lenovo, thinkpad, carbon, sleeve',
          'Location overlap: Demo Engineering Atrium',
          'Image similarity unavailable (no image AI service configured); scored on verified text, location, time, and category signals.',
        ],
      },
    },
    {
      lost_item_id: lostIds['LST-DEMO-002'],
      found_item_id: foundIds['FND-DEMO-002'],
      similarity_score: 0.84,
      match_source: 'RULE_BASED',
      status: 'PENDING',
      reviewed_by: null,
      reviewed_at: null,
      review_notes: null,
      match_reasons: {
        weightsConfigured: { image: 0.35, text: 0.3, location: 0.2, time: 0.1, category: 0.05 },
        signals: {
          image: { available: false, weight: 0.35, score: null, note: 'Image AI service not configured' },
          text: { available: true, weight: 0.3, score: 0.85, matchedTerms: ['hydro', 'flask', 'cobalt', 'blue'] },
          location: { available: true, weight: 0.2, score: 0.8 },
          time: { available: true, weight: 0.1, score: 0.9 },
          category: { available: true, weight: 0.05, score: 1.0 },
        },
        reasons: [
          'Matched descriptors: hydro, flask, cobalt, blue bottle',
          'Location overlap: Demo Sports Complex',
          'Image similarity unavailable (no image AI service configured); scored on verified text, location, time, and category signals.',
        ],
      },
    },
  ];

  const matchIds: Record<string, string> = {};
  for (const m of matchSpecs) {
    const { data: existingM } = await adminClient
      .from('matches')
      .select('id')
      .eq('lost_item_id', m.lost_item_id)
      .eq('found_item_id', m.found_item_id)
      .maybeSingle();

    if (existingM) {
      matchIds[`${m.lost_item_id}:${m.found_item_id}`] = existingM.id;
    } else {
      const { data: insM, error: mErr } = await adminClient
        .from('matches')
        .insert(m)
        .select('id')
        .single();
      if (mErr || !insM) {
        throw mapPostgresError(mErr, 'Failed seeding demo match record.');
      }
      matchIds[`${m.lost_item_id}:${m.found_item_id}`] = insM.id;
    }
  }

  // 5. Demo Claims (UNDER_REVIEW, APPROVED ready for handover, COMPLETED)
  const claimSpecs: Array<{
    claim_code: string;
    found_item_id: string;
    lost_item_id: string | null;
    match_id: string | null;
    claimant_id: string;
    ownership_proof: string;
    claimant_contact_email: string;
    claimant_contact_phone: string;
    status: ClaimStatus;
    reviewed_by: string;
    reviewed_at: string;
    review_notes: string;
  }> = [
    {
      claim_code: 'CLM-DEMO-001',
      found_item_id: foundIds['FND-DEMO-001'],
      lost_item_id: lostIds['LST-DEMO-001'],
      match_id: matchIds[`${lostIds['LST-DEMO-001']}:${foundIds['FND-DEMO-001']}`] ?? null,
      claimant_id: demoUserId,
      ownership_proof: 'Laptop has DEMO-941 asset tag underneath and cyan dot sticker near webcam.',
      claimant_contact_email: DEMO_ACCOUNT_SPECS.USER.email,
      claimant_contact_phone: DEMO_ACCOUNT_SPECS.USER.phone,
      status: 'UNDER_REVIEW',
      reviewed_by: demoStaffId,
      reviewed_at: hoursAgo(2),
      review_notes: 'Demo review request: attach invoice photo or confirm login wallpaper.',
    },
    {
      claim_code: 'CLM-DEMO-002',
      found_item_id: foundIds['FND-DEMO-004'],
      lost_item_id: null,
      match_id: null,
      claimant_id: demoUserId,
      ownership_proof: 'Keyring carries brass tag stamped with number 408 on reverse side.',
      claimant_contact_email: DEMO_ACCOUNT_SPECS.USER.email,
      claimant_contact_phone: DEMO_ACCOUNT_SPECS.USER.phone,
      status: 'APPROVED',
      reviewed_by: demoStaffId,
      reviewed_at: hoursAgo(5),
      review_notes: 'Verified stamped number 408; approved for desk pickup.',
    },
    {
      claim_code: 'CLM-DEMO-003',
      found_item_id: foundIds['FND-DEMO-003'],
      lost_item_id: lostIds['LST-DEMO-003'],
      match_id: null,
      claimant_id: demoUserId,
      ownership_proof: 'Oakley frame case containing microfiber cloth monogrammed DU.',
      claimant_contact_email: DEMO_ACCOUNT_SPECS.USER.email,
      claimant_contact_phone: DEMO_ACCOUNT_SPECS.USER.phone,
      status: 'COMPLETED',
      reviewed_by: demoStaffId,
      reviewed_at: hoursAgo(50),
      review_notes: 'Monogram and prescription case verified.',
    },
  ];

  const claimIds: Record<string, string> = {};
  for (const cl of claimSpecs) {
    const { data: existingCl } = await adminClient
      .from('claims')
      .select('id')
      .eq('claim_code', cl.claim_code)
      .maybeSingle();

    if (existingCl) {
      claimIds[cl.claim_code] = existingCl.id;
    } else {
      const { data: insCl, error: clErr } = await adminClient
        .from('claims')
        .insert(cl)
        .select('id')
        .single();
      if (clErr || !insCl) {
        throw mapPostgresError(clErr, `Failed seeding demo claim ${cl.claim_code}`);
      }
      claimIds[cl.claim_code] = insCl.id;
    }
  }

  // 6. Demo Handover Example for CLM-DEMO-003 / FND-DEMO-003
  const { data: existingHo } = await adminClient
    .from('handovers')
    .select('id')
    .eq('claim_id', claimIds['CLM-DEMO-003'])
    .maybeSingle();

  if (!existingHo) {
    const { error: hoErr } = await adminClient.from('handovers').insert({
      claim_id: claimIds['CLM-DEMO-003'],
      found_item_id: foundIds['FND-DEMO-003'],
      recipient_id: demoUserId,
      staff_id: demoStaffId,
      verification_method: 'ID_DOCUMENT',
      recipient_id_reference: 'DEMO-ID-7741',
      notes: 'Demo handover example completed cleanly.',
      status: 'COMPLETED',
      handed_over_at: hoursAgo(48),
    });
    if (hoErr) {
      logger.warn(`Demo handover seed skipped: ${hoErr.message}`);
    }
  }

  // 7. Seed demo sandbox geolocation coordinates (only if not yet stored) + default demo preferred location
  const existingPreferred = await getPreferredLocation(profiles.USER);
  if (!existingPreferred) {
    await savePreferredLocation(profiles.USER, {
      latitude: 12.9716,
      longitude: 77.5946,
      address: 'Cubbon Park Central Campus, MG Road, Bengaluru, 560001',
      city: 'Bengaluru',
      area: 'MG Road',
      pincode: '560001',
      radiusKm: 10,
    }).catch(() => undefined);
  }

  const [existingLostGeo, existingFoundGeo] = await Promise.all([
    loadGeoMetadataMap('lost_items', [lostIds['LST-DEMO-001'], lostIds['LST-DEMO-002']]),
    loadGeoMetadataMap('found_items', [
      foundIds['FND-DEMO-001'],
      foundIds['FND-DEMO-002'],
      foundIds['FND-DEMO-004'],
    ]),
  ]);

  if (!existingLostGeo.has(lostIds['LST-DEMO-001'])) {
    await persistItemGeoSidecar('lost_items', lostIds['LST-DEMO-001'], profiles.USER, {
      latitude: 12.9752,
      longitude: 77.5985,
      locationAddress: 'Engineering Atrium, MG Road, Bengaluru, 560001',
      city: 'Bengaluru',
      area: 'MG Road',
      state: 'Karnataka',
      country: 'India',
      landmark: 'Engineering Atrium',
      pincode: '560001',
      locationSource: 'MAP_PICKER',
      providedAnyCoordinate: true,
      providedAddressFields: true,
    });
  }
  if (!existingLostGeo.has(lostIds['LST-DEMO-002'])) {
    await persistItemGeoSidecar('lost_items', lostIds['LST-DEMO-002'], profiles.USER, {
      latitude: 12.9684,
      longitude: 77.5912,
      locationAddress: 'Sports Complex, Kasturba Road, Bengaluru, 560001',
      city: 'Bengaluru',
      area: 'Kasturba Road',
      state: 'Karnataka',
      country: 'India',
      landmark: 'Sports Complex',
      pincode: '560001',
      locationSource: 'MAP_PICKER',
      providedAnyCoordinate: true,
      providedAddressFields: true,
    });
  }
  if (!existingFoundGeo.has(foundIds['FND-DEMO-001'])) {
    await persistItemGeoSidecar('found_items', foundIds['FND-DEMO-001'], profiles.STAFF, {
      latitude: 12.976,
      longitude: 77.5992,
      locationAddress: 'Engineering Atrium Desk 3, MG Road, Bengaluru, 560001',
      city: 'Bengaluru',
      area: 'MG Road',
      state: 'Karnataka',
      country: 'India',
      landmark: 'Engineering Atrium Desk 3',
      pincode: '560001',
      locationSource: 'MAP_PICKER',
      providedAnyCoordinate: true,
      providedAddressFields: true,
    });
  }
  if (!existingFoundGeo.has(foundIds['FND-DEMO-002'])) {
    await persistItemGeoSidecar('found_items', foundIds['FND-DEMO-002'], profiles.STAFF, {
      latitude: 12.9698,
      longitude: 77.5924,
      locationAddress: 'Sports Complex Pavilion, Kasturba Road, Bengaluru, 560001',
      city: 'Bengaluru',
      area: 'Kasturba Road',
      state: 'Karnataka',
      country: 'India',
      landmark: 'Sports Complex Pavilion',
      pincode: '560001',
      locationSource: 'MAP_PICKER',
      providedAnyCoordinate: true,
      providedAddressFields: true,
    });
  }
  if (!existingFoundGeo.has(foundIds['FND-DEMO-004'])) {
    await persistItemGeoSidecar('found_items', foundIds['FND-DEMO-004'], profiles.STAFF, {
      latitude: 13.0215,
      longitude: 77.5671,
      locationAddress: 'Science Courtyard, Malleswaram, Bengaluru, 560012',
      city: 'Bengaluru',
      area: 'Malleswaram',
      state: 'Karnataka',
      country: 'India',
      landmark: 'Science Courtyard',
      pincode: '560012',
      locationSource: 'MAP_PICKER',
      providedAnyCoordinate: true,
      providedAddressFields: true,
    });
  }

  // 8. Seed realistic clearly-labelled Tamil Nadu sample items (11 cities, honest unrecovered states, idempotent)
  const tnLostCodes = TAMIL_NADU_DEMO_SEEDS.map((s) => `LST-DEMO-TN-${s.codeSuffix}`);
  const tnFoundCodes = TAMIL_NADU_DEMO_SEEDS.map((s) => `FND-DEMO-TN-${s.codeSuffix}`);

  const [{ data: existingTnLost }, { data: existingTnFound }] = await Promise.all([
    adminClient.from('lost_items').select('id, reference_code, image_urls').in('reference_code', tnLostCodes),
    adminClient.from('found_items').select('id, reference_code, image_urls').in('reference_code', tnFoundCodes),
  ]);

  const tnLostByCode = new Map((existingTnLost ?? []).map((r) => [r.reference_code, r]));
  const tnFoundByCode = new Map((existingTnFound ?? []).map((r) => [r.reference_code, r]));

  for (const seed of TAMIL_NADU_DEMO_SEEDS) {
    const lCode = `LST-DEMO-TN-${seed.codeSuffix}`;
    const lTargetPath = `lost-items/${demoUserId}/${lCode}.jpg`;
    const existingL = tnLostByCode.get(lCode);

    if (!existingL) {
      const lPhoto = await ensureDemoPhotoUploaded(
        LOST_ITEM_BUCKET,
        lTargetPath,
        seed.lostPhotoFile,
      );
      const { data: insertedL, error: lErr } = await adminClient
        .from('lost_items')
        .insert({
          reporter_id: demoUserId,
          reference_code: lCode,
          title: seed.lostTitle,
          description: seed.lostDesc,
          category: seed.lostCategory,
          brand: seed.lostBrand,
          color: seed.lostColor,
          distinctive_features: `Demo identification marker TN-${seed.codeSuffix}`,
          lost_location: `${seed.landmark}, ${seed.area}, ${seed.city}`,
          lost_at: hoursAgo(seed.hoursOffset),
          image_urls: [lPhoto],
          status: 'OPEN' as LostItemStatus,
        })
        .select('id')
        .single();

      if (!lErr && insertedL) {
        await persistItemGeoSidecar('lost_items', insertedL.id, profiles.USER, {
          latitude: seed.lat,
          longitude: seed.lng,
          locationAddress: `${seed.area}, ${seed.city}, Tamil Nadu ${seed.pincode}`,
          city: seed.city,
          area: seed.area,
          state: 'Tamil Nadu',
          country: 'India',
          landmark: seed.landmark,
          pincode: seed.pincode,
          locationSource: 'MAP_PICKER',
          providedAnyCoordinate: true,
          providedAddressFields: true,
        });
      }
    } else if (needsRealDemoPhotoUpgrade(existingL.image_urls, lTargetPath)) {
      const lPhoto = await ensureDemoPhotoUploaded(
        LOST_ITEM_BUCKET,
        lTargetPath,
        seed.lostPhotoFile,
      );
      await adminClient
        .from('lost_items')
        .update({ image_urls: [lPhoto] })
        .eq('id', existingL.id);
    }

    const fCode = `FND-DEMO-TN-${seed.codeSuffix}`;
    const fTargetPath = `found-items/${fCode}.jpg`;
    const existingF = tnFoundByCode.get(fCode);

    if (!existingF) {
      const fPhoto = await ensureDemoPhotoUploaded(
        FOUND_ITEM_BUCKET,
        fTargetPath,
        seed.foundPhotoFile,
      );
      const { data: insertedF, error: fErr } = await adminClient
        .from('found_items')
        .insert({
          logged_by: demoStaffId,
          storage_location_id: locationIds[seed.vaultCode],
          reference_code: fCode,
          qr_token: `00000000-0000-4000-8000-00000000e0${seed.codeSuffix}`,
          title: seed.foundTitle,
          description: seed.foundDesc,
          category: seed.foundCategory,
          brand: seed.foundBrand,
          color: seed.foundColor,
          distinctive_features: `Demo intake verification TN-FND-${seed.codeSuffix}`,
          found_location: `${seed.landmark}, ${seed.area}, ${seed.city}`,
          found_at: hoursAgo(seed.hoursOffset),
          image_urls: [fPhoto],
          finder_name: 'Demo Regional Helpdesk',
          finder_contact: 'demo-desk@demo.example.com',
          status: 'AVAILABLE' as FoundItemStatus,
        })
        .select('id')
        .single();

      if (!fErr && insertedF) {
        await persistItemGeoSidecar('found_items', insertedF.id, profiles.STAFF, {
          latitude: Math.round((seed.lat + 0.0012) * 1_000_000) / 1_000_000,
          longitude: Math.round((seed.lng + 0.0012) * 1_000_000) / 1_000_000,
          locationAddress: `${seed.area}, ${seed.city}, Tamil Nadu ${seed.pincode}`,
          city: seed.city,
          area: seed.area,
          state: 'Tamil Nadu',
          country: 'India',
          landmark: seed.landmark,
          pincode: seed.pincode,
          locationSource: 'MAP_PICKER',
          providedAnyCoordinate: true,
          providedAddressFields: true,
        });
      }
    } else if (needsRealDemoPhotoUpgrade(existingF.image_urls, fTargetPath)) {
      const fPhoto = await ensureDemoPhotoUploaded(
        FOUND_ITEM_BUCKET,
        fTargetPath,
        seed.foundPhotoFile,
      );
      await adminClient
        .from('found_items')
        .update({ image_urls: [fPhoto] })
        .eq('id', existingF.id);
    }
  }

  // 9. Seed sample item-linked notifications for Demo Sandbox once if none exist
  const [userNotifs, staffNotifs] = await Promise.all([
    listNotificationsForUser(demoUserId, { limit: 1 }),
    listNotificationsForUser(demoStaffId, { limit: 1 }),
  ]);

  if (userNotifs.items.length === 0 && foundIds['FND-DEMO-001']) {
    await notifyUser({
      userId: demoUserId,
      type: 'CLAIM_EVIDENCE_REQUESTED',
      title: 'Evidence Requested for CLM-DEMO-001',
      message: 'Demo staff requested purchase invoice or lockscreen verification for Lenovo ThinkPad X1 Carbon Ultrabook (Demo).',
      entityType: 'claims',
      entityId: claimIds['CLM-DEMO-001'],
      metadata: {
        claimCode: 'CLM-DEMO-001',
        foundItemId: foundIds['FND-DEMO-001'],
        itemTitle: 'Lenovo ThinkPad X1 Carbon Ultrabook (Demo)',
        itemCategory: 'Electronics',
        itemReferenceCode: 'FND-DEMO-001',
      },
      sendEmailTo: null,
    });
  }

  if (staffNotifs.items.length === 0 && foundIds['FND-DEMO-002']) {
    await notifyUser({
      userId: demoStaffId,
      type: 'MATCH_FOUND',
      title: 'New Match Candidate (84%) — LST-DEMO-002',
      message: 'Found FND-DEMO-002 ("Cobalt Blue Insulated Bottle (Demo)") matched with Lost LST-DEMO-002.',
      entityType: 'found_items',
      entityId: foundIds['FND-DEMO-002'],
      metadata: {
        foundItemId: foundIds['FND-DEMO-002'],
        lostItemId: lostIds['LST-DEMO-002'],
        itemTitle: 'Cobalt Blue Insulated Bottle (Demo)',
        itemCategory: 'Other',
        itemReferenceCode: 'FND-DEMO-002',
      },
      sendEmailTo: null,
    });
  }
};

export const removeDemoDatasetRecords = async (
  actor: ProfileRow,
  mode: 'TN_SAMPLE_ONLY' | 'ALL_DEMO_RECORDS' = 'TN_SAMPLE_ONLY',
): Promise<{
  removedLostCount: number;
  removedFoundCount: number;
  preservedProductionRecords: true;
}> => {
  if (actor.role !== 'ADMIN' || isDemoActor(actor)) {
    throw new ApiError(
      403,
      'Only a real authenticated ADMIN can remove demo dataset records.',
      'DEMO_SANDBOX_RESTRICTION',
    );
  }

  const scope = await getDemoProfileScope();
  if (scope.ids.length === 0) {
    return {
      removedLostCount: 0,
      removedFoundCount: 0,
      preservedProductionRecords: true,
    };
  }

  const adminClient = getSupabaseClient();
  const tnLostCodes = TAMIL_NADU_DEMO_SEEDS.map((s) => `LST-DEMO-TN-${s.codeSuffix}`);
  const tnFoundCodes = TAMIL_NADU_DEMO_SEEDS.map((s) => `FND-DEMO-TN-${s.codeSuffix}`);

  let lostQuery = adminClient
    .from('lost_items')
    .select('id, reference_code, image_urls')
    .in('reporter_id', scope.ids);
  let foundQuery = adminClient
    .from('found_items')
    .select('id, reference_code, image_urls')
    .in('logged_by', scope.ids);

  if (mode === 'TN_SAMPLE_ONLY') {
    lostQuery = lostQuery.in('reference_code', tnLostCodes);
    foundQuery = foundQuery.in('reference_code', tnFoundCodes);
  }

  const [{ data: lostRows }, { data: foundRows }] = await Promise.all([lostQuery, foundQuery]);
  const lostList = (lostRows ?? []) as Array<{ id: string; reference_code: string; image_urls: string[] }>;
  const foundList = (foundRows ?? []) as Array<{ id: string; reference_code: string; image_urls: string[] }>;
  const lostIds = lostList.map((r) => r.id);
  const foundIds = foundList.map((r) => r.id);

  if (foundIds.length > 0) {
    await adminClient.from('handovers').delete().in('found_item_id', foundIds);
    await adminClient.from('claims').delete().in('found_item_id', foundIds);
    await adminClient.from('matches').delete().in('found_item_id', foundIds);
    await adminClient.from('audit_logs').delete().in('entity_id', foundIds);
    await adminClient.from('found_items').delete().in('id', foundIds);

    const foundPaths = foundList.flatMap((r) => r.image_urls ?? []).filter((p) => !p.startsWith('http'));
    if (foundPaths.length > 0) {
      await adminClient.storage.from(FOUND_ITEM_BUCKET).remove(foundPaths);
    }
  }

  if (lostIds.length > 0) {
    await adminClient.from('matches').delete().in('lost_item_id', lostIds);
    await adminClient.from('audit_logs').delete().in('entity_id', lostIds);
    await adminClient.from('lost_items').delete().in('id', lostIds);

    const lostPaths = lostList.flatMap((r) => r.image_urls ?? []).filter((p) => !p.startsWith('http'));
    if (lostPaths.length > 0) {
      await adminClient.storage.from(LOST_ITEM_BUCKET).remove(lostPaths);
    }
  }

  await recordAuditLog({
    actorId: actor.id,
    actorRole: actor.role,
    action: 'ADMIN_REMOVE_DEMO_DATASET',
    entityType: 'system',
    metadata: {
      mode,
      removedLostCount: lostIds.length,
      removedFoundCount: foundIds.length,
    },
  });

  return {
    removedLostCount: lostIds.length,
    removedFoundCount: foundIds.length,
    preservedProductionRecords: true,
  };
};

export const authenticateDemoAccount = async (roleInput: unknown): Promise<{
  requiresEmailConfirmation: boolean;
  session: {
    accessToken: string;
    refreshToken: string;
    expiresAt: number | null;
    expiresIn: number | null;
  };
  user: {
    id: string;
    email: string;
    emailConfirmedAt: string | null;
  };
  profile: ProfileRow & { isDemo: true };
}> => {
  if (!isValidUserRole(roleInput)) {
    throw new ApiError(400, 'Demo role must be USER, STAFF, or ADMIN.');
  }

  const role: UserRole = roleInput;
  const spec = DEMO_ACCOUNT_SPECS[role];
  const password = getDemoDerivedPassword(role);

  await ensureDemoSandboxData();

  const authClient = createSupabaseAuthClient();
  let loginRes = await authClient.auth.signInWithPassword({
    email: spec.email,
    password,
  });

  if (loginRes.error) {
    // Re-sync derived secret password ONLY for the reserved demo account if secret rotated.
    const adminClient = getSupabaseClient();
    const scope = await getDemoProfileScope();
    const demoUid = scope.byRole[role];
    if (demoUid) {
      await adminClient.auth.admin.updateUserById(demoUid, {
        password,
        email_confirm: true,
        app_metadata: { is_demo: true, demo_role: role },
      });
      loginRes = await authClient.auth.signInWithPassword({
        email: spec.email,
        password,
      });
    }
  }

  if (loginRes.error || !loginRes.data.user || !loginRes.data.session) {
    throw mapSupabaseAuthError(
      loginRes.error ?? new Error('Unable to establish real Supabase Auth demo session.'),
    );
  }

  const adminClient = getSupabaseClient();
  const { data: profileData, error: profErr } = await adminClient
    .from('profiles')
    .select('*')
    .eq('id', loginRes.data.user.id)
    .single();

  if (profErr || !profileData) {
    throw mapPostgresError(profErr, 'Demo profile missing.');
  }

  const profile = profileData as ProfileRow;
  if (!profile.is_active || profile.role !== role) {
    throw new ApiError(403, 'Demo account permissions mismatch.');
  }

  await recordAuditLog({
    actorId: profile.id,
    actorRole: profile.role,
    action: 'USER_DEMO_LOGIN',
    entityType: 'profiles',
    entityId: profile.id,
    metadata: { email: profile.email, isDemo: true, role: profile.role },
  });

  return {
    requiresEmailConfirmation: false,
    session: {
      accessToken: loginRes.data.session.access_token,
      refreshToken: loginRes.data.session.refresh_token,
      expiresAt: loginRes.data.session.expires_at ?? null,
      expiresIn: loginRes.data.session.expires_in ?? null,
    },
    user: {
      id: loginRes.data.user.id,
      email: loginRes.data.user.email ?? spec.email,
      emailConfirmedAt: loginRes.data.user.email_confirmed_at ?? null,
    },
    profile: {
      ...profile,
      isDemo: true,
    },
  };
};
