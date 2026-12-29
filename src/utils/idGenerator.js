// src/utils/idGenerator.js
let lastId = 0;

const generateUniqueId = () => {
  const now = Date.now();
  lastId = now > lastId ? now : lastId + 1;
  return lastId;
};

export default generateUniqueId;