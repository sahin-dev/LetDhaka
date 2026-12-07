"use client";

import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { useEffect, useMemo } from "react";
import { Circle, MapContainer, Marker, TileLayer, useMap, useMapEvents } from "react-leaflet";
import { formatBDTShort } from "@/lib/format";

export type MapPoint = { id: string; lat: number; lng: number; price: number; title?: string };

const DHAKA: [number, number] = [23.7808, 90.4026];
const TILE = "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png";
const ATTR = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';

function pinIcon(price: number, active: boolean) {
  return L.divIcon({
    className: `price-pin${active ? " active" : ""}`,
    html: `<div>${formatBDTShort(price)}</div>`,
    iconSize: [0, 0],
  });
}

const dotIcon = L.divIcon({
  className: "",
  html: '<div style="width:22px;height:22px;border-radius:999px;background:#146556;border:4px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,.3);transform:translate(-50%,-50%)"></div>',
  iconSize: [0, 0],
});

function FitBounds({ points }: { points: MapPoint[] }) {
  const map = useMap();
  const key = points.map((p) => p.id).join(",");
  useEffect(() => {
    if (!points.length) return;
    if (points.length === 1) map.setView([points[0].lat, points[0].lng], 15);
    else map.fitBounds(L.latLngBounds(points.map((p) => [p.lat, p.lng])), { padding: [48, 48], maxZoom: 15 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, map]);
  return null;
}

export type MapRadius = { lat: number; lng: number; km: number; onMove: (lat: number, lng: number) => void };

const CIRCLE_STYLE = { color: "#146556", fillColor: "#259b80", fillOpacity: 0.12, weight: 2, dashArray: "6 6" };

/** Search circle: draggable centre, redrawn as the radius changes; clicking the map moves the centre. */
function RadiusLayer({ lat, lng, km, onMove }: MapRadius) {
  const map = useMap();
  useMapEvents({ click: (e) => onMove(e.latlng.lat, e.latlng.lng) });
  useEffect(() => {
    const bounds = L.circle([lat, lng], { radius: km * 1000 }).getBounds();
    map.fitBounds(bounds, { padding: [32, 32], animate: true });
  }, [lat, lng, km, map]);
  const handlers = useMemo(
    () => ({
      dragend(e: L.LeafletEvent) {
        const p = (e.target as L.Marker).getLatLng();
        onMove(p.lat, p.lng);
      },
    }),
    [onMove],
  );
  return (
    <>
      <Circle center={[lat, lng]} radius={km * 1000} pathOptions={CIRCLE_STYLE} interactive={false} />
      <Marker position={[lat, lng]} draggable icon={dotIcon} eventHandlers={handlers} zIndexOffset={2000} />
    </>
  );
}

/** Map of listings with price pins, optionally with a radius-search circle. */
export function ListingsMapInner({
  points,
  activeId,
  radius,
  onSelect,
  onHover,
}: {
  points: MapPoint[];
  activeId?: string | null;
  radius?: MapRadius;
  onSelect?: (id: string) => void;
  onHover?: (id: string | null) => void;
}) {
  return (
    <MapContainer center={radius ? [radius.lat, radius.lng] : DHAKA} zoom={12} scrollWheelZoom className="h-full w-full" zoomControl>
      <TileLayer url={TILE} attribution={ATTR} />
      {radius ? <RadiusLayer {...radius} /> : <FitBounds points={points} />}
      {points.map((p) => (
        <Marker
          key={p.id}
          position={[p.lat, p.lng]}
          icon={pinIcon(p.price, p.id === activeId)}
          zIndexOffset={p.id === activeId ? 1000 : 0}
          title={p.title}
          eventHandlers={{
            click: () => onSelect?.(p.id),
            mouseover: () => onHover?.(p.id),
            mouseout: () => onHover?.(null),
          }}
        />
      ))}
    </MapContainer>
  );
}

/** Approximate-location map for a single listing (circle, not a pin). */
export function AreaMapInner({ lat, lng, exact }: { lat: number; lng: number; exact?: boolean }) {
  return (
    <MapContainer center={[lat, lng]} zoom={15} scrollWheelZoom={false} className="h-full w-full">
      <TileLayer url={TILE} attribution={ATTR} />
      {exact ? (
        <Marker position={[lat, lng]} icon={dotIcon} />
      ) : (
        <Circle center={[lat, lng]} radius={220} pathOptions={{ color: "#146556", fillColor: "#259b80", fillOpacity: 0.18, weight: 2 }} />
      )}
    </MapContainer>
  );
}

function ClickToSet({ onChange }: { onChange: (lat: number, lng: number) => void }) {
  useMapEvents({ click: (e) => onChange(e.latlng.lat, e.latlng.lng) });
  return null;
}

function Recenter({ lat, lng }: { lat: number; lng: number }) {
  const map = useMap();
  useEffect(() => {
    map.setView([lat, lng], Math.max(map.getZoom(), 15));
  }, [lat, lng, map]);
  return null;
}

/** Map where the landlord drops the building pin. */
export function PinPickerInner({ lat, lng, onChange }: { lat: number; lng: number; onChange: (lat: number, lng: number) => void }) {
  const handlers = useMemo(
    () => ({
      dragend(e: L.LeafletEvent) {
        const p = (e.target as L.Marker).getLatLng();
        onChange(p.lat, p.lng);
      },
    }),
    [onChange],
  );
  return (
    <MapContainer center={[lat, lng]} zoom={15} scrollWheelZoom className="h-full w-full">
      <TileLayer url={TILE} attribution={ATTR} />
      <Recenter lat={lat} lng={lng} />
      <ClickToSet onChange={onChange} />
      <Marker position={[lat, lng]} draggable icon={dotIcon} eventHandlers={handlers} />
    </MapContainer>
  );
}
