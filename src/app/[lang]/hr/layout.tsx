import HrLayoutGate from "./HrLayoutGate";

export default function HRLayout({ children }: { children: React.ReactNode }) {
  return (
    <HrLayoutGate>
      {children}
    </HrLayoutGate>
  );
}
