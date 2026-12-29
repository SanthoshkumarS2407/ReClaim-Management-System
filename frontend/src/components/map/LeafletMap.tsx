import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { NearbyDiscoveryItem } from '../../types/location';

interface LeafletMapProps {
  mode: 'picker' | 'discovery' | 'readonly';
  centerLat?: number | null;
  centerLng?: number | null;
  zoom?: number;
  selectedLat?: number | null;
  selectedLng?: number | null;
  radiusKm?: number | null;
  markers?: NearbyDiscoveryItem[];
  onSelectCoordinates?: (lat: number, lng: number) => void;
  onOpenMarkerItem?: (item: NearbyDiscoveryItem) => void;
  heightClassName?: string;
}

const DEFAULT_CENTER: [number, number] = [11.6643, 78.146];

const createUserIcon = (): L.DivIcon =>
  L.divIcon({
    className: 'slf-map-pin-user',
    html: `<div style="width:22px;height:22px;border:2px solid #0A0A0A;background:#EE3A24;border-radius:9999px;box-shadow:0 2px 6px rgba(0,0,0,0.35);display:flex;align-items:center;justify-content:center;"><div style="width:6px;height:6px;background:#FFFFFF;border-radius:9999px;"></div></div>`,
    iconSize: [22, 22],
    iconAnchor: [11, 11],
  });

const createItemIcon = (itemType: 'LOST' | 'FOUND'): L.DivIcon => {
  const isFound = itemType === 'FOUND';
  const bg = isFound ? '#EE3A24' : '#0A0A0A';
  const letter = isFound ? 'F' : 'L';
  return L.divIcon({
    className: `slf-map-pin-${itemType.toLowerCase()}`,
    html: `<div style="width:26px;height:26px;background:${bg};color:#FFFFFF;border:2px solid #FFFFFF;outline:1.5px solid #0A0A0A;font-family:ui-monospace,monospace;font-size:11px;font-weight:700;display:flex;align-items:center;justify-content:center;box-shadow:0 2px 6px rgba(0,0,0,0.3);">${letter}</div>`,
    iconSize: [26, 26],
    iconAnchor: [13, 13],
    popupAnchor: [0, -14],
  });
};

const buildSafePopupElement = (
  item: NearbyDiscoveryItem,
  onOpenMarkerItem?: (item: NearbyDiscoveryItem) => void,
): HTMLElement => {
  const root = document.createElement('div');
  root.style.minWidth = '200px';
  root.style.maxWidth = '240px';
  root.style.fontFamily = 'Inter, sans-serif';

  const thumb = item.signed_image_urls[0] ?? item.thumbnail_urls[0];
  if (thumb) {
    const img = document.createElement('img');
    img.src = thumb;
    img.alt = item.title;
    img.style.width = '100%';
    img.style.height = '112px';
    img.style.objectFit = 'contain';
    img.style.background = '#F7F7F7';
    img.style.border = '1px solid #E5E5E5';
    img.style.marginBottom = '8px';
    root.appendChild(img);
  }

  const badgeRow = document.createElement('div');
  badgeRow.style.display = 'flex';
  badgeRow.style.justifyContent = 'space-between';
  badgeRow.style.alignItems = 'center';
  badgeRow.style.gap = '6px';
  badgeRow.style.marginBottom = '4px';

  const refEl = document.createElement('span');
  refEl.textContent = `${item.itemType} · ${item.reference_code}`;
  refEl.style.fontFamily = 'ui-monospace, monospace';
  refEl.style.fontSize = '10px';
  refEl.style.fontWeight = '700';
  refEl.style.color = item.itemType === 'FOUND' ? '#EE3A24' : '#0A0A0A';
  badgeRow.appendChild(refEl);

  if (typeof item.distanceKm === 'number') {
    const distEl = document.createElement('span');
    distEl.textContent = `${item.distanceKm} km`;
    distEl.style.fontFamily = 'ui-monospace, monospace';
    distEl.style.fontSize = '10px';
    distEl.style.fontWeight = '700';
    distEl.style.color = '#0A0A0A';
    badgeRow.appendChild(distEl);
  }
  root.appendChild(badgeRow);

  const titleEl = document.createElement('div');
  titleEl.textContent = item.title;
  titleEl.style.fontWeight = '700';
  titleEl.style.fontSize = '13px';
  titleEl.style.color = '#0A0A0A';
  titleEl.style.marginBottom = '3px';
  root.appendChild(titleEl);

  const metaEl = document.createElement('div');
  metaEl.textContent = `${item.category} · ${item.locationLabel}`;
  metaEl.style.fontSize = '11px';
  metaEl.style.color = '#525252';
  metaEl.style.marginBottom = '8px';
  root.appendChild(metaEl);

  if (onOpenMarkerItem) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = 'View Details';
    btn.style.width = '100%';
    btn.style.padding = '6px 10px';
    btn.style.background = '#EE3A24';
    btn.style.color = '#FFFFFF';
    btn.style.border = '1px solid #0A0A0A';
    btn.style.fontSize = '11px';
    btn.style.fontWeight = '700';
    btn.style.textTransform = 'uppercase';
    btn.style.cursor = 'pointer';
    btn.addEventListener('click', (ev) => {
      ev.preventDefault();
      onOpenMarkerItem(item);
    });
    root.appendChild(btn);
  }

  return root;
};

export function LeafletMap({
  mode,
  centerLat,
  centerLng,
  zoom = 13,
  selectedLat,
  selectedLng,
  radiusKm,
  markers = [],
  onSelectCoordinates,
  onOpenMarkerItem,
  heightClassName = 'h-72 sm:h-80 lg:h-96',
}: LeafletMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const pickerMarkerRef = useRef<L.Marker | null>(null);
  const userMarkerRef = useRef<L.Marker | null>(null);
  const radiusCircleRef = useRef<L.Circle | null>(null);
  const itemLayerRef = useRef<L.LayerGroup | null>(null);
  const onSelectRef = useRef(onSelectCoordinates);
  const onOpenRef = useRef(onOpenMarkerItem);

  const centerRef = useRef({ centerLat, centerLng, selectedLat, selectedLng, zoom });

  useEffect(() => {
    onSelectRef.current = onSelectCoordinates;
    onOpenRef.current = onOpenMarkerItem;
    centerRef.current = { centerLat, centerLng, selectedLat, selectedLng, zoom };
  }, [centerLat, centerLng, onOpenMarkerItem, onSelectCoordinates, selectedLat, selectedLng, zoom]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const init = centerRef.current;
    const initialCenter: [number, number] =
      typeof init.selectedLat === 'number' && typeof init.selectedLng === 'number'
        ? [init.selectedLat, init.selectedLng]
        : typeof init.centerLat === 'number' && typeof init.centerLng === 'number'
          ? [init.centerLat, init.centerLng]
          : DEFAULT_CENTER;

    const map = L.map(el, {
      center: initialCenter,
      zoom: init.zoom,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    itemLayerRef.current = L.layerGroup().addTo(map);

    if (mode === 'picker') {
      map.on('click', (ev: L.LeafletMouseEvent) => {
        const lat = Math.round(ev.latlng.lat * 1_000_000) / 1_000_000;
        const lng = Math.round(ev.latlng.lng * 1_000_000) / 1_000_000;
        onSelectRef.current?.(lat, lng);
      });
    }

    mapRef.current = map;

    const resizeObserver = new ResizeObserver(() => {
      map.invalidateSize();
    });
    resizeObserver.observe(el);

    setTimeout(() => {
      map.invalidateSize();
    }, 120);

    return () => {
      resizeObserver.disconnect();
      map.remove();
      mapRef.current = null;
      pickerMarkerRef.current = null;
      userMarkerRef.current = null;
      radiusCircleRef.current = null;
      itemLayerRef.current = null;
    };
  }, [mode]);

  // Update selected / user pin + optional search radius circle
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const hasSelection =
      typeof selectedLat === 'number' &&
      typeof selectedLng === 'number' &&
      Number.isFinite(selectedLat) &&
      Number.isFinite(selectedLng);

    if (mode === 'picker' || mode === 'readonly') {
      if (hasSelection) {
        if (!pickerMarkerRef.current) {
          const marker = L.marker([selectedLat, selectedLng], {
            draggable: mode === 'picker',
            icon: createUserIcon(),
          }).addTo(map);
          if (mode === 'picker') {
            marker.on('dragend', () => {
              const pos = marker.getLatLng();
              const lat = Math.round(pos.lat * 1_000_000) / 1_000_000;
              const lng = Math.round(pos.lng * 1_000_000) / 1_000_000;
              onSelectRef.current?.(lat, lng);
            });
          }
          pickerMarkerRef.current = marker;
        } else {
          pickerMarkerRef.current.setLatLng([selectedLat, selectedLng]);
        }
        map.setView([selectedLat, selectedLng], Math.max(map.getZoom(), zoom));
      } else if (pickerMarkerRef.current) {
        pickerMarkerRef.current.remove();
        pickerMarkerRef.current = null;
      }
    }

    if (mode === 'discovery') {
      if (hasSelection) {
        if (!userMarkerRef.current) {
          userMarkerRef.current = L.marker([selectedLat, selectedLng], {
            icon: createUserIcon(),
          })
            .bindPopup('<strong>Your Selected Search Location</strong>')
            .addTo(map);
        } else {
          userMarkerRef.current.setLatLng([selectedLat, selectedLng]);
        }
      } else if (userMarkerRef.current) {
        userMarkerRef.current.remove();
        userMarkerRef.current = null;
      }
    }

    if (
      hasSelection &&
      typeof radiusKm === 'number' &&
      Number.isFinite(radiusKm) &&
      radiusKm > 0
    ) {
      if (!radiusCircleRef.current) {
        radiusCircleRef.current = L.circle([selectedLat, selectedLng], {
          radius: radiusKm * 1000,
          color: '#EE3A24',
          weight: 1.5,
          dashArray: '6 4',
          fillColor: '#EE3A24',
          fillOpacity: 0.05,
        }).addTo(map);
      } else {
        radiusCircleRef.current.setLatLng([selectedLat, selectedLng]);
        radiusCircleRef.current.setRadius(radiusKm * 1000);
      }
    } else if (radiusCircleRef.current) {
      radiusCircleRef.current.remove();
      radiusCircleRef.current = null;
    }
  }, [mode, radiusKm, selectedLat, selectedLng, zoom]);

  // Update item markers cleanly in discovery mode
  useEffect(() => {
    const map = mapRef.current;
    const group = itemLayerRef.current;
    if (!map || !group) return;

    group.clearLayers();
    const boundsPoints: [number, number][] = [];

    if (
      typeof selectedLat === 'number' &&
      typeof selectedLng === 'number' &&
      Number.isFinite(selectedLat) &&
      Number.isFinite(selectedLng)
    ) {
      boundsPoints.push([selectedLat, selectedLng]);
    }

    for (const item of markers) {
      if (
        typeof item.latitude !== 'number' ||
        typeof item.longitude !== 'number' ||
        !Number.isFinite(item.latitude) ||
        !Number.isFinite(item.longitude)
      ) {
        continue;
      }
      const m = L.marker([item.latitude, item.longitude], {
        icon: createItemIcon(item.itemType),
      });
      m.bindPopup(() => buildSafePopupElement(item, onOpenRef.current));
      m.addTo(group);
      boundsPoints.push([item.latitude, item.longitude]);
    }

    if (mode === 'discovery' && boundsPoints.length > 1) {
      map.fitBounds(boundsPoints, { padding: [36, 36], maxZoom: 15 });
    } else if (mode === 'discovery' && boundsPoints.length === 1) {
      map.setView(boundsPoints[0], zoom);
    }
  }, [markers, mode, selectedLat, selectedLng, zoom]);

  return (
    <div
      className={`relative z-0 w-full overflow-hidden border border-swiss-black bg-swiss-surface ${heightClassName}`}
    >
      <div ref={containerRef} className="h-full w-full" />
    </div>
  );
}
