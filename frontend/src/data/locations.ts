export interface CityPreset {
  name: string;
  state: string;
  country: string;
  lat: number;
  lng: number;
}

export const DEFAULT_COUNTRY = 'India';
export const DEFAULT_STATE = 'Tamil Nadu';

export const TAMIL_NADU_CITIES: readonly CityPreset[] = [
  { name: 'Salem', state: 'Tamil Nadu', country: 'India', lat: 11.6643, lng: 78.146 },
  { name: 'Chennai', state: 'Tamil Nadu', country: 'India', lat: 13.0827, lng: 80.2707 },
  { name: 'Coimbatore', state: 'Tamil Nadu', country: 'India', lat: 11.0168, lng: 76.9558 },
  { name: 'Madurai', state: 'Tamil Nadu', country: 'India', lat: 9.9252, lng: 78.1198 },
  { name: 'Tiruchirappalli', state: 'Tamil Nadu', country: 'India', lat: 10.7905, lng: 78.7047 },
  { name: 'Erode', state: 'Tamil Nadu', country: 'India', lat: 11.341, lng: 77.7172 },
  { name: 'Tiruppur', state: 'Tamil Nadu', country: 'India', lat: 11.1085, lng: 77.3411 },
  { name: 'Vellore', state: 'Tamil Nadu', country: 'India', lat: 12.9165, lng: 79.1325 },
  { name: 'Thanjavur', state: 'Tamil Nadu', country: 'India', lat: 10.787, lng: 79.1378 },
  { name: 'Tirunelveli', state: 'Tamil Nadu', country: 'India', lat: 8.7139, lng: 77.7567 },
  { name: 'Karur', state: 'Tamil Nadu', country: 'India', lat: 10.9601, lng: 78.0766 },
  { name: 'Namakkal', state: 'Tamil Nadu', country: 'India', lat: 11.2189, lng: 78.1674 },
  { name: 'Dharmapuri', state: 'Tamil Nadu', country: 'India', lat: 12.1211, lng: 78.1582 },
  { name: 'Hosur', state: 'Tamil Nadu', country: 'India', lat: 12.7409, lng: 77.8253 },
  { name: 'Krishnagiri', state: 'Tamil Nadu', country: 'India', lat: 12.5186, lng: 78.2137 },
  { name: 'Kanchipuram', state: 'Tamil Nadu', country: 'India', lat: 12.8342, lng: 79.7036 },
  { name: 'Dindigul', state: 'Tamil Nadu', country: 'India', lat: 10.3673, lng: 77.9803 },
  { name: 'Nagercoil', state: 'Tamil Nadu', country: 'India', lat: 8.1833, lng: 77.4119 },
  { name: 'Thoothukudi', state: 'Tamil Nadu', country: 'India', lat: 8.7642, lng: 78.1348 },
  { name: 'Cuddalore', state: 'Tamil Nadu', country: 'India', lat: 11.748, lng: 79.7714 },
  { name: 'Kumbakonam', state: 'Tamil Nadu', country: 'India', lat: 10.9617, lng: 79.3881 },
  { name: 'Villupuram', state: 'Tamil Nadu', country: 'India', lat: 11.9401, lng: 79.4861 },
  { name: 'Bengaluru', state: 'Karnataka', country: 'India', lat: 12.9716, lng: 77.5946 },
];

export const INDIAN_STATES: readonly string[] = [
  'Tamil Nadu',
  'Karnataka',
  'Kerala',
  'Andhra Pradesh',
  'Telangana',
  'Puducherry',
  'Maharashtra',
  'Delhi',
  'Other',
];

export const findCityPreset = (cityName: string): CityPreset | undefined => {
  const needle = cityName.trim().toLowerCase();
  if (!needle) return undefined;
  return TAMIL_NADU_CITIES.find((c) => c.name.toLowerCase() === needle);
};
