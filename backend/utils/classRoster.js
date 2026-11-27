const UNASSIGNED_CLASS_NAME = 'Unassigned';

const normalizeClassName = (value) => (typeof value === 'string' ? value.trim() : '');

const buildClassRoster = (schoolClasses = [], students = []) => {
  const classesByName = new Map();

  const getClassGroup = (name, id) => {
    const normalizedName = normalizeClassName(name) || UNASSIGNED_CLASS_NAME;
    const key = normalizedName.toLowerCase();
    if (!classesByName.has(key)) {
      classesByName.set(key, {
        ...(id == null ? {} : { _id: id }),
        name: normalizedName,
        students: []
      });
    }
    return classesByName.get(key);
  };

  schoolClasses.forEach((schoolClass) => {
    if (normalizeClassName(schoolClass.name)) getClassGroup(schoolClass.name, schoolClass._id);
  });

  students.forEach((student) => {
    getClassGroup(student.class).students.push({
      _id: student._id,
      studentId: student.studentId || '',
      name: student.name,
      stream: student.stream || ''
    });
  });

  const roster = [...classesByName.values()];
  roster.forEach((classGroup) => {
    classGroup.students.sort((left, right) => (
      left.name.localeCompare(right.name)
      || left.studentId.localeCompare(right.studentId)
    ));
  });

  return roster.sort((left, right) => {
    const leftUnassigned = left.name.toLowerCase() === UNASSIGNED_CLASS_NAME.toLowerCase();
    const rightUnassigned = right.name.toLowerCase() === UNASSIGNED_CLASS_NAME.toLowerCase();
    if (leftUnassigned !== rightUnassigned) return leftUnassigned ? 1 : -1;
    return left.name.localeCompare(right.name);
  });
};

module.exports = { buildClassRoster, UNASSIGNED_CLASS_NAME };
