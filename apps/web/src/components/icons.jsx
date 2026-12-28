/**
 * Small line icons drawn as SVG (no icon library). Size follows the text.
 * Every icon button also has a title so its meaning shows on hover.
 */
const Svg = ({ children }) => (
  <svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
);

export const PlusIcon = () => <Svg><path d="M12 5v14M5 12h14" /></Svg>;
export const TrashIcon = () => <Svg><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" /></Svg>;
export const UploadIcon = () => <Svg><path d="M12 16V4M7 9l5-5 5 5M4 20h16" /></Svg>;
export const GridIcon = () => <Svg><rect x="3" y="4" width="18" height="16" rx="1" /><path d="M3 10h18M3 15h18M10 4v16" /></Svg>;
export const ClockIcon = () => <Svg><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></Svg>;
export const ClearIcon = () => <Svg><path d="M6 6l12 12M18 6L6 18" /></Svg>;
export const PencilIcon = () => <Svg><path d="M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4" /></Svg>;
export const CheckIcon = () => <Svg><path d="M5 12l5 5L19 7" /></Svg>;
export const ArrowLeftIcon = () => <Svg><path d="M19 12H5M11 6l-6 6 6 6" /></Svg>;
export const ArrowRightIcon = () => <Svg><path d="M5 12h14M13 6l6 6-6 6" /></Svg>;
export const FileIcon = () => <Svg><path d="M6 3h8l4 4v14H6zM14 3v4h4M9 13h6M9 17h6" /></Svg>;
export const JobsIcon = () => <Svg><path d="M9 4h6l1 2h3v14H5V6h3z" /><path d="M9 12h6M9 16h4" /></Svg>;
export const EquipmentIcon = () => <Svg><rect x="4" y="3" width="16" height="18" rx="2" /><path d="M8 8h8M8 12h8M8 16h5" /></Svg>;
export const ThermometerIcon = () => <Svg><path d="M12 3v10" /><circle cx="12" cy="17" r="4" /></Svg>;
export const SearchIcon = () => <Svg><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></Svg>;
export const WarningIcon = () => <Svg><path d="M12 3l10 18H2z" /><path d="M12 10v5M12 18h.01" /></Svg>;
export const PeopleIcon = () => <Svg><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c.5-3.5 3.2-5.5 6.5-5.5s6 2 6.5 5.5" /><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.8c2 .7 3.3 2.5 3.5 5.2" /></Svg>;
export const HomeIcon = () => <Svg><path d="M3 11l9-7 9 7" /><path d="M5 10v10h14V10" /></Svg>;
export const BuildingIcon = () => <Svg><path d="M4 21V5h10v16M14 9h6v12" /><path d="M7 9h4M7 13h4M7 17h4" /></Svg>;
export const ChevronIcon = () => <Svg><path d="M9 6l6 6-6 6" /></Svg>;
export const OvenIcon = () => <Svg><rect x="3" y="4" width="18" height="16" rx="2" /><rect x="6" y="7" width="12" height="8" rx="1" /><path d="M8 18h2M14 18h2" /></Svg>;
export const MenuIcon = () => <Svg><path d="M4 7h16M4 12h16M4 17h16" /></Svg>;
export const ChevronDownIcon = () => <Svg><path d="M6 9l6 6 6-6" /></Svg>;
export const LogoutIcon = () => <Svg><path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3" /><path d="M10 17l-5-5 5-5M5 12h11" /></Svg>;
