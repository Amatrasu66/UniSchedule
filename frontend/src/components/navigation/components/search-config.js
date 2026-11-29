import {
  BookOpen,
  CalendarDays,
  ClipboardCheck,
  DoorOpen,
  FileText,
  Layers,
  School,
  Users,
  UsersRound,
} from "lucide-react";

export const CATEGORY_CONFIG = {
  navigation: { label: "Pages & Navigation", icon: FileText },
  faculty: { label: "Faculty", icon: Users },
  subjects: { label: "Subjects", icon: BookOpen },
  programs: { label: "Programs & Enrollments", icon: School },
  sections: { label: "Sections", icon: UsersRound },
  assignments: { label: "Teaching Assignments", icon: ClipboardCheck },
  rooms: { label: "Rooms", icon: DoorOpen },
  specializations: { label: "Specializations", icon: Layers },
  scheduled: { label: "Scheduled Classes", icon: CalendarDays },
};
