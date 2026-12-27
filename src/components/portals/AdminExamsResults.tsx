import { usePage } from '../ui/usePage.tsx';
import { activePeriod } from '../../utils/academicCalendar.ts';
import { canAccessAdminModule } from '../../utils/adminPermissions.ts';
import React, { useState } from 'react';
import { BookOpen, ClipboardList, Printer, Search, Users } from 'lucide-react';
import { useERP } from '../../context/ERPContext.tsx';
import {
  AssessmentType,
  calculateGrade,
} from '../../types/erp.ts';
import { PrintableReportCardModal } from '../ui/PrintDocuments.tsx';
import { formatPakistanDate, getPakistanDate } from '../../utils/localization.ts';

type ExamSection = 'overview' | 'performance' | 'assessments' | 'reports';

const tabs: { id: ExamSection; label: string }[] = [
  { id: 'overview', label: 'Academic overview' },
  { id: 'performance', label: 'Student performance' },
  { id: 'assessments', label: 'Assessments' },
  { id: 'reports', label: 'Report cards' },
];

const inputClass =
  'min-h-10 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white';
const panelClass =
  'rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900';

export const AdminExamsResults: React.FC<{ openCalendar: () => void }> = ({ openCalendar }) => {
  const { state, mutate, currentUser } = useERP();
  const { term } = activePeriod(state);
  const examClasses = state.classes.filter(c => c.status === 'Active' && c.academicYearId === term?.academicYearId);
  const canConfigure = canAccessAdminModule(currentUser, 'school-settings', 'manage');
  const [section, setSection] = useState<ExamSection>('overview');
  const [assessmentQuery, setAssessmentQuery] = useState('');
  const [assessmentType, setAssessmentType] = useState('all');
  const [assessmentStatus, setAssessmentStatus] = useState('all');
  const [assessmentClass, setAssessmentClass] = useState('all');
  const [assessmentSort, setAssessmentSort] = useState<'date' | 'name' | 'average'>('date');
  const [assessmentReviewId, setAssessmentReviewId] = useState<string | null>(null);
  const [performanceQuery, setPerformanceQuery] = useState('');
  const [performanceClass, setPerformanceClass] = useState('all');
  const [performanceSection, setPerformanceSection] = useState('all');
  const [performanceStudentId, setPerformanceStudentId] = useState<string | null>(null);
  const [reportQuery, setReportQuery] = useState('');
  const [reportClass, setReportClass] = useState('all');
  const [reportStudentId, setReportStudentId] = useState<string | null>(null);
  const [createAssessment, setCreateAssessment] = useState(false);
  const initialExamClassId = examClasses[0]?.id || '';
  const initialExamSectionId =
    state.sections.find((item) => item.classId === initialExamClassId)?.id || '';
  const [examTitle, setExamTitle] = useState('');
  const [examType, setExamType] = useState<AssessmentType>('Midterm Exam');
  const [examClassId, setExamClassId] = useState(initialExamClassId);
  const [examSectionId, setExamSectionId] = useState(initialExamSectionId);
  const [examSubjectId, setExamSubjectId] = useState(state.subjects[0]?.id || '');
  const [examMaxMarks, setExamMaxMarks] = useState(0);
  const [examDate, setExamDate] = useState(() => getPakistanDate());

  const currentYearId = state.schoolSettings.currentAcademicYearId;
  const currentYear = state.academicYears.find((year) => year.id === currentYearId);
  const assessmentsById = new Map(state.assessments.map((assessment) => [assessment.id, assessment]));
  const marksByAssessment = new Map<string, typeof state.studentMarks>();
  state.studentMarks.forEach((mark) => {
    const assessmentMarks = marksByAssessment.get(mark.assessmentId) || [];
    assessmentMarks.push(mark);
    marksByAssessment.set(mark.assessmentId, assessmentMarks);
  });
  const studentsBySection = new Map<string, number>();
  state.studentProfiles.forEach((profile) => {
    const key = `${profile.classId}:${profile.sectionId}`;
    studentsBySection.set(key, (studentsBySection.get(key) || 0) + 1);
  });
  const assessmentAverageById = new Map(
    state.assessments.map((assessment) => {
      const marks = marksByAssessment.get(assessment.id) || [];
      const maximum = marks.length * assessment.maxMarks;
      return [
        assessment.id,
        maximum > 0
          ? marks.reduce((sum, mark) => sum + mark.obtainedMarks, 0) / maximum
          : -1,
      ] as const;
    })
  );
  const publishedAssessments = state.assessments.filter(
    (assessment) =>
      assessment.academicYearId === currentYearId &&
      (assessment.workflowStatus === 'Approved' || assessment.workflowStatus === 'Locked')
  );
  const publishedIds = new Set(publishedAssessments.map((assessment) => assessment.id));
  const publishedMarkCountByStudent = new Map<string, number>();
  state.studentMarks.forEach((mark) => {
    if (publishedIds.has(mark.assessmentId)) {
      publishedMarkCountByStudent.set(
        mark.studentId,
        (publishedMarkCountByStudent.get(mark.studentId) || 0) + 1
      );
    }
  });
  const publishedMarks = state.studentMarks.filter((mark) => publishedIds.has(mark.assessmentId));
  const overallTotals = publishedMarks.reduce(
    (totals, mark) => {
      const assessment = assessmentsById.get(mark.assessmentId);
      if (assessment) {
        totals.obtained += mark.obtainedMarks;
        totals.maximum += assessment.maxMarks;
      }
      return totals;
    },
    { obtained: 0, maximum: 0 }
  );
  const overallPercentage =
    overallTotals.maximum > 0
      ? Number(((overallTotals.obtained / overallTotals.maximum) * 100).toFixed(1))
      : null;
  const passRate =
    publishedMarks.length > 0
      ? Math.round(
          (publishedMarks.filter((mark) => {
            const assessment = assessmentsById.get(mark.assessmentId);
            return assessment && mark.obtainedMarks >= assessment.passMarks;
          }).length /
            publishedMarks.length) *
            100
        )
      : null;
  const attentionStudentIds = new Set(
    publishedMarks
      .filter((mark) => {
        const assessment = assessmentsById.get(mark.assessmentId);
        return assessment && mark.obtainedMarks < assessment.passMarks;
      })
      .map((mark) => mark.studentId)
  );

  const classSummaries = state.classes
    .map((schoolClass) => {

      const classMarks = publishedMarks.filter((mark) =>
        assessmentsById.get(mark.assessmentId)?.classId === schoolClass.id
      );
      const max = classMarks.reduce((sum, mark) => {
        const assessment = assessmentsById.get(mark.assessmentId);
        return sum + (assessment?.maxMarks || 0);
      }, 0);
      const obtained = classMarks.reduce((sum, mark) => sum + mark.obtainedMarks, 0);
      return {
        id: schoolClass.id,
        name: schoolClass.name,
        average: max > 0 ? Number(((obtained / max) * 100).toFixed(1)) : null,
      };
    })
    .filter((item) => item.average !== null);

  const subjectSummaries = state.subjects
    .map((subject) => {
      const assessments = publishedAssessments.filter((assessment) => assessment.subjectId === subject.id);
      const marks = publishedMarks.filter((mark) =>
        assessmentsById.get(mark.assessmentId)?.subjectId === subject.id
      );
      const max = marks.reduce((sum, mark) => {
        const assessment = assessments.find((item) => item.id === mark.assessmentId);
        return sum + (assessment?.maxMarks || 0);
      }, 0);
      const obtained = marks.reduce((sum, mark) => sum + mark.obtainedMarks, 0);
      return {
        name: subject.name,
        average: max > 0 ? Number(((obtained / max) * 100).toFixed(1)) : null,
      };
    })
    .filter((item) => item.average !== null)
    .sort((left, right) => (right.average || 0) - (left.average || 0));

  const trend = publishedAssessments
    .map((assessment) => {
      const marks = marksByAssessment.get(assessment.id) || [];
      const maximum = marks.length * assessment.maxMarks;
      const obtained = marks.reduce((sum, mark) => sum + mark.obtainedMarks, 0);
      return {
        id: assessment.id,
        label: assessment.title,
        date: assessment.scheduledDate,
        average: maximum > 0 ? Number(((obtained / maximum) * 100).toFixed(1)) : null,
      };
    })
    .filter((item) => item.average !== null)
    .sort((left, right) => left.date.localeCompare(right.date));

  const usersById = new Map(state.users.map(u => [u.id, u]));
  const allStudents = state.studentProfiles
    .map((profile) => ({
      profile,
      user: usersById.get(profile.userId),
      schoolClass: state.classes.find((item) => item.id === profile.classId),
      schoolSection: state.sections.find((item) => item.id === profile.sectionId),
    }))
    .filter((item) => item.user);

  const matchingPerformanceStudents = allStudents.filter(({ profile, user }) => {
    const query = performanceQuery.trim().toLocaleLowerCase();
    const matchesQuery =
      !query ||
      [user?.fullName, user?.id, profile.admissionNo, profile.rollNo]
        .filter(Boolean)
        .some((value) => value!.toLocaleLowerCase().includes(query));
    return (
      matchesQuery &&
      (performanceClass === 'all' || profile.classId === performanceClass) &&
      (performanceSection === 'all' || profile.sectionId === performanceSection)
    );
  });
  const selectedPerformanceStudent = allStudents.find(
    (item) => item.profile.userId === performanceStudentId
  );
  const performanceAssessments = selectedPerformanceStudent
    ? state.assessments
        .filter(
          (assessment) =>
            assessment.academicYearId === currentYearId &&
            assessment.classId === selectedPerformanceStudent.profile.classId &&
            assessment.sectionId === selectedPerformanceStudent.profile.sectionId
        )
        .sort((left, right) => left.scheduledDate.localeCompare(right.scheduledDate))
    : [];
  const performanceMarks = selectedPerformanceStudent
    ? performanceAssessments
        .map((assessment) => ({
          assessment,
          mark: state.studentMarks.find(
            (item) =>
              item.assessmentId === assessment.id &&
              item.studentId === selectedPerformanceStudent.profile.userId
          ),
        }))
    : [];
  const publishedPerformanceMarks = performanceMarks.filter(
    (entry) =>
      entry.mark &&
      (entry.assessment.workflowStatus === 'Approved' || entry.assessment.workflowStatus === 'Locked')
  );
  const performanceTotals = publishedPerformanceMarks.reduce(
    (totals, entry) => ({
      obtained: totals.obtained + (entry.mark?.obtainedMarks || 0),
      maximum: totals.maximum + entry.assessment.maxMarks,
    }),
    { obtained: 0, maximum: 0 }
  );
  const studentAverage =
    performanceTotals.maximum > 0
      ? Number(((performanceTotals.obtained / performanceTotals.maximum) * 100).toFixed(1))
      : null;
  const studentSubjectSummaries = state.subjects
    .map((subject) => {
      const entries = publishedPerformanceMarks.filter(
        (entry) => entry.assessment.subjectId === subject.id && entry.mark
      );
      const maximum = entries.reduce((sum, entry) => sum + entry.assessment.maxMarks, 0);
      const obtained = entries.reduce((sum, entry) => sum + (entry.mark?.obtainedMarks || 0), 0);
      return {
        subject,
        count: entries.length,
        maximum,
        obtained,
        percentage: maximum ? calculateGrade(obtained, maximum).percentage : null,
        grade: maximum ? calculateGrade(obtained, maximum).grade : '—',
      };
    })
    .filter((summary) => summary.count > 0);
  const selectedAttendance = selectedPerformanceStudent
    ? state.attendanceRecords.filter(
        (record) => record.studentId === selectedPerformanceStudent.profile.userId
      )
    : [];
  const attendancePercentage =
    selectedAttendance.length > 0
      ? Math.round(
          (selectedAttendance.filter(
            (record) =>
              record.status === 'Present' ||
              record.status === 'Late' ||
              (record.status === 'Approved Leave' &&
                state.schoolSettings.approvedLeaveCountsAsPresent)
          ).length /
            selectedAttendance.length) *
            100
        )
      : null;

  const filteredAssessments = state.assessments
    .filter((assessment) => {
      const subject = state.subjects.find((item) => item.id === assessment.subjectId);
      const schoolClass = state.classes.find((item) => item.id === assessment.classId);
      const sectionName = state.sections.find((item) => item.id === assessment.sectionId)?.name || '';
      const searchText = [
        assessment.title,
        subject?.name,
        schoolClass?.name,
        sectionName,
        assessment.type,
      ]
        .filter(Boolean)
        .join(' ')
        .toLocaleLowerCase();
      return (
        searchText.includes(assessmentQuery.trim().toLocaleLowerCase()) &&
        (assessmentType === 'all' || assessment.type === assessmentType) &&
        (assessmentStatus === 'all' || assessment.workflowStatus === assessmentStatus) &&
        (assessmentClass === 'all' || assessment.classId === assessmentClass)
      );
    })
    .sort((left, right) => {
      if (assessmentSort === 'name') return left.title.localeCompare(right.title);
      if (assessmentSort === 'average') {
        return (assessmentAverageById.get(right.id) ?? -1) - (assessmentAverageById.get(left.id) ?? -1);
      }
      return right.scheduledDate.localeCompare(left.scheduledDate);
    });

  const matchingReportStudents = allStudents.filter(({ profile, user }) => {
    const query = reportQuery.trim().toLocaleLowerCase();
    return (
      !query ||
      [user?.fullName, user?.id, profile.admissionNo]
        .filter(Boolean)
        .some((value) => value!.toLocaleLowerCase().includes(query))
    ) && (reportClass === 'all' || profile.classId === reportClass);
  });
  const reportStudent = allStudents.find((item) => item.profile.userId === reportStudentId);

  const openReportCard = (studentId: string) => {
    setReportStudentId(studentId);
  };

  const matchingPerformanceStudentsPage = usePage(matchingPerformanceStudents, 'Student performance', [performanceClass, performanceQuery, performanceSection]);
  const performanceMarksPage = usePage(performanceMarks, 'Marks', [performanceStudentId]);
  const filteredAssessmentsPage = usePage(filteredAssessments, 'Assessments', [assessmentClass, assessmentStatus, assessmentQuery, assessmentSort, assessmentType]);
  const matchingReportStudentsPage = usePage(matchingReportStudents, 'Report cards', [reportQuery, reportClass]);

  return (
    <div className="space-y-5">
      <header className={`${panelClass} flex flex-col gap-3 p-4 sm:flex-row sm:items-end sm:justify-between sm:p-5`}>
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-500">
            Academics · {currentYear?.name || 'Current academic year'}
          </p>
          <h2 className="mt-1 text-xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-2xl">
            Academic performance
          </h2>
        </div>
        {section !== 'assessments' && <button
          type="button"
          onClick={() => {
            setSection('assessments');
            setCreateAssessment(Boolean(term && examClasses.length));
          }}
          className="inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-lg bg-[#1e5b48] px-4 text-xs font-semibold text-white hover:bg-[#174a3b]"
        >
          <ClipboardList className="h-4 w-4" />
          Create assessment
        </button>}
      </header>

      <div role="tablist" aria-label="Exams and results sections" className="flex max-w-full gap-1 overflow-x-auto rounded-xl bg-slate-200/70 p-1 dark:bg-slate-800">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={section === tab.id}
            onClick={() => setSection(tab.id)}
            className={`min-h-10 shrink-0 rounded-lg px-3 text-xs font-semibold transition-colors ${
              section === tab.id
                ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {section === 'overview' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            {[
              {
                label: 'Overall average',
                value: overallPercentage === null ? '—' : `${overallPercentage}%`,
                hint: 'Weighted total: obtained ÷ maximum marks',
                icon: BookOpen,
              },
              {
                label: 'Pass rate',
                value: passRate === null ? '—' : `${passRate}%`,
                hint: 'Scores meeting the assessment pass mark',
                icon: ClipboardList,
              },
              {
                label: 'Published assessments',
                value: `${publishedAssessments.length}`,
                hint: 'Current academic year',
                icon: ClipboardList,
              },
              {
                label: 'Students to review',
                value: `${attentionStudentIds.size}`,
                hint: 'At least one published mark below its pass mark',
                icon: Users,
              },
            ].map(({ label, value, hint, icon: Icon }) => (
              <article key={label} className={`${panelClass} p-4`}>
                <div className="flex items-start justify-between gap-2">
                  <p className="text-xs font-medium text-slate-500">{label}</p>
                  <Icon className="h-4 w-4 text-[#1e5b48]" aria-hidden="true" />
                </div>
                <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900 dark:text-white">{value}</p>
                <p className="mt-1 text-[11px] leading-4 text-slate-500 dark:text-slate-400">{hint}</p>
              </article>
            ))}
          </div>

          <div className="grid gap-4 xl:grid-cols-2">
            <section className={`${panelClass} p-4 sm:p-5`}>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">Class averages</h2>
              <p className="mt-1 text-[11px] text-slate-500">Weighted published marks in the current academic year.</p>
              <div className="mt-4 space-y-3">
                {classSummaries.length ? classSummaries.map((item) => (
                  <div key={item.id}>
                    <div className="mb-1 flex justify-between gap-3 text-xs">
                      <span className="text-slate-700 dark:text-slate-200">{item.name}</span>
                      <span className="font-mono font-semibold">{item.average}%</span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                      <div className="h-full rounded-full bg-[#1e5b48]" style={{ width: `${Math.min(item.average || 0, 100)}%` }} />
                    </div>
                  </div>
                )) : <p className="text-xs text-slate-500">No published class results for this academic year.</p>}
              </div>
            </section>

            <section className={`${panelClass} p-4 sm:p-5`}>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">Subject performance</h2>
              <p className="mt-1 text-[11px] text-slate-500">Weighted percentages from published records only.</p>
              <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
                {subjectSummaries.length ? subjectSummaries.slice(0, 8).map((item) => (
                  <div key={item.name} className="flex items-center justify-between gap-3 py-2 text-xs">
                    <span className="truncate text-slate-700 dark:text-slate-200">{item.name}</span>
                    <span className="shrink-0 font-mono font-semibold">{item.average}%</span>
                  </div>
                )) : <p className="py-2 text-xs text-slate-500">No published subject results for this academic year.</p>}
              </div>
            </section>
          </div>

          <section className={`${panelClass} p-4 sm:p-5`}>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">Assessment trend</h2>
            <p className="mt-1 text-[11px] text-slate-500">Average score per published assessment, shown chronologically.</p>
            <div className="mt-4 flex min-h-32 items-end gap-2 overflow-x-auto pb-1">
              {trend.length ? trend.map((item) => (
                <div key={item.id} className="flex w-16 shrink-0 flex-col items-center gap-1.5" title={`${item.label}: ${item.average}%`}>
                  <span className="text-[10px] font-mono text-slate-500">{item.average}%</span>
                  <div className="flex h-20 w-8 items-end rounded-md bg-slate-100 dark:bg-slate-800">
                    <div className="w-full rounded-md bg-indigo-500" style={{ height: `${Math.max(4, Math.min(item.average || 0, 100))}%` }} />
                  </div>
                  <span className="w-full truncate text-center text-[9px] text-slate-500">{item.date}</span>
                </div>
              )) : <p className="self-center text-xs text-slate-500">Trend will appear when published assessment records are available.</p>}
            </div>
          </section>
        </div>
      )}

      {section === 'performance' && (
        <div className="space-y-4">
          <section className={`${panelClass} p-4 sm:p-5`}>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">Find a student</h2>
            <p className="mt-1 text-[11px] text-slate-500">Search by student name or ID. Class and section filters are optional.</p>
            <div className="mt-3 grid gap-2 sm:grid-cols-[minmax(0,1fr)_180px_180px]">
              <label className="relative">
                <span className="sr-only">Search students by name or ID</span>
                <Search className="absolute left-3 top-3 h-4 w-4 text-slate-400" aria-hidden="true" />
                <input className={`${inputClass} w-full pl-9`} value={performanceQuery} onChange={(event) => setPerformanceQuery(event.target.value)} placeholder="Name, admission number, or student ID" />
              </label>
              <select aria-label="Filter students by class" className={inputClass} value={performanceClass} onChange={(event) => { setPerformanceClass(event.target.value); setPerformanceSection('all'); }}>
                <option value="all">All classes</option>
                {state.classes.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
              <select aria-label="Filter students by section" className={inputClass} value={performanceSection} onChange={(event) => setPerformanceSection(event.target.value)}>
                <option value="all">All sections</option>
                {state.sections.filter((item) => performanceClass === 'all' || item.classId === performanceClass).map((item) => (
                  <option key={item.id} value={item.id}>{state.classes.find((cls) => cls.id === item.classId)?.name} · {item.name}</option>
                ))}
              </select>
            </div>
            {(performanceClass !== 'all' || performanceSection !== 'all') && (
              <button type="button" onClick={() => { setPerformanceClass('all'); setPerformanceSection('all'); }} className="mt-2 text-[11px] font-semibold text-[#1e5b48] hover:underline dark:text-blue-400">
                Clear class and section filters
              </button>
            )}
            {performanceQuery.trim() && (
              <div className="mt-3 max-h-52 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-800">
                {matchingPerformanceStudents.length ? matchingPerformanceStudentsPage.rows.map(({ profile, user, schoolClass, schoolSection }) => (
                  <button key={profile.userId} type="button" onClick={() => setPerformanceStudentId(profile.userId)} className="flex min-h-12 w-full flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-3 py-2 text-left last:border-b-0 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/60">
                    <span className="text-xs font-semibold text-slate-900 dark:text-white">{user?.fullName}</span>
                    <span className="text-[11px] text-slate-500">{profile.admissionNo} · {schoolClass?.name} · {schoolSection?.name}</span>
                  </button>
                )) : <p className="p-3 text-xs text-slate-500">No students match this search and filter combination.</p>}
              </div>
            )}
          {performanceQuery.trim() && matchingPerformanceStudentsPage.controls}
          </section>

          {selectedPerformanceStudent && (
            <>
              <section className={`${panelClass} flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5`}>
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Student performance · {currentYear?.name || 'Current academic year'}</p>
                  <h2 className="mt-1 text-lg font-bold text-slate-900 dark:text-white">{selectedPerformanceStudent.user?.fullName}</h2>
                  <p className="mt-1 text-xs text-slate-500">{selectedPerformanceStudent.profile.admissionNo} · {selectedPerformanceStudent.schoolClass?.name} · {selectedPerformanceStudent.schoolSection?.name}</p>
                </div>
                <div className="flex gap-5">
                  <div><p className="text-[11px] text-slate-500">Weighted average</p><p className="text-lg font-bold">{studentAverage === null ? '—' : `${studentAverage}%`}</p></div>
                  <div><p className="text-[11px] text-slate-500">Attendance</p><p className="text-lg font-bold">{attendancePercentage === null ? '—' : `${attendancePercentage}%`}</p></div>
                </div>
              </section>
              {studentSubjectSummaries.length > 0 && (
                <section className={`${panelClass} p-4 sm:p-5`}>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">Subject performance</h3>
                  <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                    {studentSubjectSummaries.map((summary) => (
                      <div key={summary.subject.id} className="flex items-center justify-between gap-3 rounded-lg bg-slate-50 px-3 py-2.5 dark:bg-slate-800/60">
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-slate-800 dark:text-slate-100">{summary.subject.name}</p>
                          <p className="mt-0.5 text-[10px] text-slate-500">{summary.count} published · {summary.obtained}/{summary.maximum} marks</p>
                        </div>
                        <div className="shrink-0 text-right">
                          <p className="text-xs font-bold tabular-nums">{summary.percentage}%</p>
                          <p className="text-[10px] text-slate-500">Grade {summary.grade}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              )}
              <section className={`${panelClass} overflow-hidden`}>
                <div className="border-b border-slate-200 p-4 dark:border-slate-800">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">Assessment results</h3>
                  <p className="mt-1 text-[11px] text-slate-500">Actual scores are shown with their publication status. Missing marks are not treated as zero.</p>
                </div>
                <div className="overflow-x-auto">
                <table className="w-full min-w-[820px] text-left text-xs">
                    <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500 dark:bg-slate-800/60">
                      <tr><th className="px-4 py-3">Assessment</th><th className="px-4 py-3">Subject</th><th className="px-4 py-3">Date</th><th className="px-4 py-3 text-right">Score</th><th className="px-4 py-3">Grade</th><th className="px-4 py-3">Status</th></tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {performanceMarks.length ? performanceMarksPage.rows.map(({ assessment, mark }) => {
                        const isPublished = assessment.workflowStatus === 'Approved' || assessment.workflowStatus === 'Locked';
                        const percentage = mark && isPublished ? calculateGrade(mark.obtainedMarks, assessment.maxMarks).percentage : null;
                        return (
                          <tr key={assessment.id}>
                            <td className="px-4 py-3"><span className="font-semibold text-slate-900 dark:text-white">{assessment.title}</span><span className="ml-2 text-slate-500">{assessment.type}</span></td>
                            <td className="px-4 py-3">{state.subjects.find((item) => item.id === assessment.subjectId)?.name || '—'}</td>
                            <td className="px-4 py-3 font-mono">{assessment.scheduledDate}</td>
                            <td className="px-4 py-3 text-right font-mono">{mark ? `${mark.obtainedMarks} / ${assessment.maxMarks}${percentage === null ? '' : ` · ${percentage}%`}` : '—'}</td>
                            <td className="px-4 py-3 font-semibold">{mark && isPublished ? mark.grade || '—' : '—'}</td>
                            <td className="px-4 py-3">
                              <span className={`rounded-full px-2 py-1 text-[10px] font-semibold ${isPublished ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300' : mark ? 'bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300' : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'}`}>
                                {isPublished ? 'Published' : mark ? `Unpublished · ${assessment.workflowStatus}` : `Missing · ${assessment.workflowStatus}`}
                              </span>
                            </td>
                          </tr>
                        );
                      }) : <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-500">No assessments are configured for this student’s class and section this year.</td></tr>}
                    </tbody>
                  </table>
                </div>
          {performanceMarksPage.controls}
              </section>
            </>
          )}
        </div>
      )}

      {section === 'assessments' && (
        <div className="space-y-4">
          <section className={`${panelClass} p-4 sm:p-5`}>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">Assessments</h2>
                <p className="mt-1 text-[11px] text-slate-500">Teachers enter marks and publish results.</p>
              </div>
              <button type="button" disabled={!term || !examClasses.length} onClick={() => setCreateAssessment((open) => !open)} className="disabled:cursor-not-allowed disabled:opacity-50 min-h-9 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800">
                {createAssessment ? 'Close form' : 'Create assessment'}
              </button>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-3 rounded-lg bg-slate-50 p-3 text-xs dark:bg-slate-950">
              <span>{term ? currentYear?.name + ' · ' + term.name + ' · ' + formatPakistanDate(term.startDate) + ' – ' + formatPakistanDate(term.endDate)
                : 'Activate a term in Academic Calendar to create assessments.'}</span>
              {term && !examClasses.length && <span>Link a class to this year before creating assessments.</span>}
              {term && examClasses.length > 0 && state.classes.some(c => !c.academicYearId && c.status === 'Active') && <span>Missing a class? Link it in Academic Calendar.</span>}
              {canConfigure && <button type="button" onClick={openCalendar} className="font-semibold underline">Academic Calendar</button>}
            </div>
            {createAssessment && term && (
              <form
                className="mt-4 grid gap-3 border-t border-slate-200 pt-4 dark:border-slate-800 sm:grid-cols-2 xl:grid-cols-3"
                onSubmit={async (event) => {
                  event.preventDefault();
                  const result = await mutate('CREATE_ASSESSMENT', {
                    title: examTitle,
                    type: examType,
                    classId: examClassId,
                    sectionId: examSectionId,
                    subjectId: examSubjectId,
                    maxMarks: examMaxMarks,
                    passMarks: Math.round(examMaxMarks * 0.4),
                    scheduledDate: examDate,
                    dueDate: examDate,
                  }, 'Assessment Created');
                  if (result.ok) {
                    setExamTitle('');
                    setCreateAssessment(false);
                  }
                }}
              >
                <label className="grid gap-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 sm:col-span-2 xl:col-span-3">
                  Assessment name
                  <input className={inputClass} value={examTitle} onChange={(event) => setExamTitle(event.target.value)} required placeholder="e.g. Term 1 Midterm — Mathematics" />
                </label>
                <label className="grid gap-1 text-[11px] font-medium text-slate-600 dark:text-slate-300">Type
                  <select className={inputClass} value={examType} onChange={(event) => setExamType(event.target.value as AssessmentType)}>
                    {(['Midterm Exam', 'Final Exam', 'Quiz', 'Assignment', 'CP', 'Lab Practical'] as AssessmentType[]).map((type) => <option key={type}>{type}</option>)}
                  </select>
                </label>
                <label className="grid gap-1 text-[11px] font-medium text-slate-600 dark:text-slate-300">Maximum marks
                  <input className={inputClass} type="number" min={1} value={examMaxMarks || ''} onChange={(event) => setExamMaxMarks(Number(event.target.value))} required />
                </label>
                <label className="grid gap-1 text-[11px] font-medium text-slate-600 dark:text-slate-300">Date
                  <input className={inputClass} type="date" min={term.startDate} max={term.endDate} value={examDate} onChange={(event) => setExamDate(event.target.value)} required />
                </label>
                <label className="grid gap-1 text-[11px] font-medium text-slate-600 dark:text-slate-300">Class
                  <select className={inputClass} value={examClassId} onChange={(event) => {
                    const nextClassId = event.target.value;
                    setExamClassId(nextClassId);
                    const firstSection = state.sections.find((item) => item.classId === nextClassId);
                    setExamSectionId(firstSection?.id || '');
                  }}>
                    {examClasses.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                  </select>
                </label>
                <label className="grid gap-1 text-[11px] font-medium text-slate-600 dark:text-slate-300">Section
                  <select className={inputClass} value={examSectionId} onChange={(event) => setExamSectionId(event.target.value)}>
                    {!examSectionId && <option value="">Select a section</option>}
                    {state.sections.filter((item) => item.classId === examClassId).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                  </select>
                </label>
                <label className="grid gap-1 text-[11px] font-medium text-slate-600 dark:text-slate-300">Subject
                  <select className={inputClass} value={examSubjectId} onChange={(event) => setExamSubjectId(event.target.value)}>
                    {!examSubjectId && <option value="">Select a subject</option>}
                    {state.subjects.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                  </select>
                </label>
                {!state.sections.some(item => item.classId === examClassId) || !state.subjects.length ? (
                  <p className="self-center text-xs text-amber-800 dark:text-amber-300" role="status">
                    {!state.sections.some(item => item.classId === examClassId) ? 'Add a section for this class' : 'Add a subject'} in Classes &amp; Subjects first.
                  </p>
                ) : <p className="self-center text-xs text-slate-600 dark:text-slate-300">Passing marks: {examMaxMarks > 0 ? Math.round(examMaxMarks * 0.4) : '—'} (40%)</p>}
                <button type="submit" disabled={!examTitle.trim() || examMaxMarks <= 0 || !examSectionId || !examSubjectId} className="min-h-10 rounded-lg bg-[#1e5b48] px-4 text-xs font-semibold text-white hover:bg-[#174a3b] disabled:cursor-not-allowed disabled:opacity-50">
                  Save assessment
                </button>
              </form>
            )}
          </section>

          <section className={`${panelClass} overflow-hidden`}>
            <div className="grid gap-2 border-b border-slate-200 p-4 dark:border-slate-800 sm:grid-cols-2 xl:grid-cols-5">
              <label className="relative sm:col-span-2 xl:col-span-2">
                <span className="sr-only">Search assessments</span>
                <Search className="absolute left-3 top-3 h-4 w-4 text-slate-400" aria-hidden="true" />
                <input className={`${inputClass} w-full pl-9`} value={assessmentQuery} onChange={(event) => setAssessmentQuery(event.target.value)} placeholder="Search name, subject, class" />
              </label>
              <select aria-label="Filter assessments by type" className={inputClass} value={assessmentType} onChange={(event) => setAssessmentType(event.target.value)}>
                <option value="all">All types</option>
                {(['Midterm Exam', 'Final Exam', 'Quiz', 'Assignment', 'CP', 'Lab Practical'] as AssessmentType[]).map((type) => <option key={type}>{type}</option>)}
              </select>
              <select aria-label="Filter assessments by status" className={inputClass} value={assessmentStatus} onChange={(event) => setAssessmentStatus(event.target.value)}>
                <option value="all">All statuses</option>
                {['Draft', 'Submitted', 'Approved', 'Returned', 'Locked'].map((status) => <option key={status}>{status}</option>)}
              </select>
              <div className="flex gap-2">
                <select aria-label="Filter assessments by class" className={`${inputClass} min-w-0 flex-1`} value={assessmentClass} onChange={(event) => setAssessmentClass(event.target.value)}>
                  <option value="all">All classes</option>
                  {state.classes.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                </select>
                <select aria-label="Sort assessments" className={`${inputClass} min-w-0 flex-1`} value={assessmentSort} onChange={(event) => setAssessmentSort(event.target.value as typeof assessmentSort)}>
                  <option value="date">Newest date</option><option value="name">Name</option><option value="average">Average</option>
                </select>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[950px] text-left text-xs">
                <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500 dark:bg-slate-800/60">
                  <tr><th className="px-4 py-3">Assessment</th><th className="px-4 py-3">Type · subject</th><th className="px-4 py-3">Class · section</th><th className="px-4 py-3">Date</th><th className="px-4 py-3 text-right">Assessed</th><th className="px-4 py-3 text-right">Average</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Results</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredAssessmentsPage.rows.map((assessment) => {
                    const marks = marksByAssessment.get(assessment.id) || [];
                    const classSize = studentsBySection.get(`${assessment.classId}:${assessment.sectionId}`) || 0;
                    const averageValue = assessmentAverageById.get(assessment.id) ?? -1;
                    const average = averageValue >= 0 ? Number((averageValue * 100).toFixed(1)) : null;
                    return (
                      <React.Fragment key={assessment.id}>
                        <tr>
                          <td className="px-4 py-3"><span className="font-semibold text-slate-900 dark:text-white">{assessment.title}</span><span className="mt-0.5 block text-[10px] text-slate-500">{assessment.maxMarks} max · {assessment.passMarks} to pass</span></td>
                          <td className="px-4 py-3">{assessment.type}<span className="mt-0.5 block text-[10px] text-slate-500">{state.subjects.find((item) => item.id === assessment.subjectId)?.name || '—'}</span></td>
                          <td className="px-4 py-3">{state.classes.find((item) => item.id === assessment.classId)?.name || '—'} · {state.sections.find((item) => item.id === assessment.sectionId)?.name || '—'}</td>
                          <td className="px-4 py-3 font-mono">{assessment.scheduledDate}</td>
                          <td className="px-4 py-3 text-right font-mono">{marks.length} / {classSize}</td>
                          <td className="px-4 py-3 text-right font-mono">{average === null ? '—' : `${average}%`}</td>
                          <td className="px-4 py-3"><span className="rounded-full bg-slate-100 px-2 py-1 text-[10px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">{assessment.workflowStatus}</span></td>
                          <td className="px-4 py-3"><button type="button" onClick={() => setAssessmentReviewId(assessmentReviewId === assessment.id ? null : assessment.id)} className="font-semibold text-[#1e5b48] hover:underline dark:text-blue-400">{assessmentReviewId === assessment.id ? 'Hide results' : 'Review results'}</button></td>
                        </tr>
                        {assessmentReviewId === assessment.id && (
                          <tr><td colSpan={8} className="bg-slate-50/80 px-4 py-3 dark:bg-slate-950/40">
                            <div className="flex flex-wrap gap-x-5 gap-y-1 text-[11px] text-slate-600 dark:text-slate-300">
                              {state.studentProfiles.filter((profile) => profile.classId === assessment.classId && profile.sectionId === assessment.sectionId).map((profile) => {
                                const student = state.users.find((user) => user.id === profile.userId);
                                const mark = marks.find((item) => item.studentId === profile.userId);
                                const published = assessment.workflowStatus === 'Approved' || assessment.workflowStatus === 'Locked';
                                return <span key={profile.userId}><strong>{student?.fullName || profile.admissionNo}:</strong> {mark ? `${mark.obtainedMarks}/${assessment.maxMarks}${published ? '' : ' · unpublished'}` : 'Missing mark'}</span>;
                              })}
                            </div>
                          </td></tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                  {!filteredAssessments.length && <tr><td colSpan={8} className="px-4 py-10 text-center text-slate-500">No assessments match these filters.</td></tr>}
                </tbody>
              </table>
            </div>
          {filteredAssessmentsPage.controls}
          </section>
        </div>
      )}

      {section === 'reports' && (
        <section className={`${panelClass} overflow-hidden`}>
          <div className="flex flex-col gap-3 border-b border-slate-200 p-4 dark:border-slate-800 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">Student report cards</h2>
              <p className="mt-1 text-[11px] text-slate-500">Generate printable reports using published records only. Printing can also save as PDF.</p>
            </div>
            <div className="grid gap-2 sm:grid-cols-[minmax(220px,1fr)_180px]">
              <label className="relative">
                <span className="sr-only">Search students for report cards</span>
                <Search className="absolute left-3 top-3 h-4 w-4 text-slate-400" aria-hidden="true" />
                <input className={`${inputClass} w-full pl-9`} aria-label="Search report cards" value={reportQuery} onChange={(event) => setReportQuery(event.target.value)} placeholder="Search by student name or ID" />
              </label>
              <select aria-label="Filter reports by class" className={inputClass} value={reportClass} onChange={(event) => setReportClass(event.target.value)}>
                <option value="all">All classes</option>
                {state.classes.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-xs">
              <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500 dark:bg-slate-800/60">
                <tr><th className="px-4 py-3">Student</th><th className="px-4 py-3">Admission no.</th><th className="px-4 py-3">Class · section</th><th className="px-4 py-3 text-right">Published assessments</th><th className="px-4 py-3 text-right">Report</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {matchingReportStudentsPage.rows.map(({ profile, user, schoolClass, schoolSection }) => {
                  const publishedCount = publishedMarkCountByStudent.get(profile.userId) || 0;
                  return <tr key={profile.userId}>
                    <td className="px-4 py-3 font-semibold text-slate-900 dark:text-white">{user?.fullName}</td>
                    <td className="px-4 py-3 font-mono">{profile.admissionNo}</td>
                    <td className="px-4 py-3">{schoolClass?.name} · {schoolSection?.name}</td>
                    <td className="px-4 py-3 text-right font-mono">{publishedCount}</td>
                    <td className="px-4 py-3 text-right"><button type="button" onClick={() => openReportCard(profile.userId)} className="inline-flex min-h-8 items-center gap-1.5 font-semibold text-[#1e5b48] hover:underline dark:text-blue-400"><Printer className="h-3.5 w-3.5" />View / print</button></td>
                  </tr>;
                })}
                {!matchingReportStudents.length && <tr><td colSpan={5} className="px-4 py-10 text-center text-slate-500">No students match this search.</td></tr>}
              </tbody>
            </table>
          </div>
          {matchingReportStudentsPage.controls}
        </section>
      )}

      {reportStudent && reportStudent.user && (
        <PrintableReportCardModal
          studentUser={reportStudent.user}
          studentProfile={reportStudent.profile}
          classObj={reportStudent.schoolClass}
          sectionObj={reportStudent.schoolSection}
          assessments={state.assessments}
          marks={state.studentMarks}
          subjects={state.subjects}
          schoolSettings={state.schoolSettings}
          academicYearName={currentYear?.name}
          academicYearStartDate={currentYear?.startDate}
          academicYearEndDate={currentYear?.endDate}
          evaluations={state.studentEvaluations}
          onClose={() => setReportStudentId(null)}
        />
      )}
    </div>
  );
};
