import { LayoutDashboard } from 'lucide-react';
import { NavLink } from 'react-router-dom';
import { paths } from '../app/paths';
import './tablero.css';

/** The entry of the board in the top bar: a word on a wide screen, only its icon on a phone (the name stays for readers). */
export function TableroLink() {
  return (
    <NavLink to={paths.tablero()} className="gw-tablero-link" aria-label="Tablero">
      <LayoutDashboard aria-hidden="true" />
      <span className="gw-tablero-link__text">Tablero</span>
    </NavLink>
  );
}
