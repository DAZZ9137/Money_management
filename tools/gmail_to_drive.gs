/**
 * 뱅크샐러드 내보내기 메일(ZIP 첨부)을 구글드라이브 폴더에 자동 저장 — Google Apps Script
 * 각자(DAZZ, LaLa) 자기 구글 계정의 script.google.com 에서 따로 설치한다.
 *
 * 1) 새 프로젝트에 이 코드를 붙여 넣고 DRIVE_FOLDER_ID 에 저장할 폴더 ID를 넣는다
 *    (편한가계부 백업 폴더와 같은 곳을 쓰면 셀프자산관리가 두 파일을 함께 찾는다)
 * 2) 함수 install 을 ▶ 실행 → 권한 허용. 30분마다 새 메일을 확인한다(급할 때는 saveGmailAttachmentsToDrive 를 직접 ▶ 실행).
 *
 * 메일 단위로 처리 기록을 남겨, Gmail이 여러 내보내기 메일을 한 대화로 묶어도 새 메일을 놓치지 않는다.
 * 첨부는 뱅크샐러드가 만든 암호 ZIP 그대로 저장한다(열지 않음).
 */
const SEARCH_QUERY = 'from:export-noreply@banksalad.com has:attachment filename:zip newer_than:7d';
const DRIVE_FOLDER_ID = '여기에_폴더_ID';
const PROCESSED_LABEL_NAME = '처리완료';

function saveGmailAttachmentsToDrive() {
  const folder = DriveApp.getFolderById(DRIVE_FOLDER_ID);
  const label = GmailApp.getUserLabelByName(PROCESSED_LABEL_NAME) || GmailApp.createLabel(PROCESSED_LABEL_NAME);
  const props = PropertiesService.getScriptProperties();
  const done = new Set(JSON.parse(props.getProperty('doneIds') || '[]'));
  let saved = 0;
  for (const thread of GmailApp.search(SEARCH_QUERY, 0, 30)) {
    let touched = false;
    for (const message of thread.getMessages()) {
      if (done.has(message.getId())) continue;
      touched = true;
      const dateStr = Utilities.formatDate(message.getDate(), 'Asia/Seoul', 'yyyy-MM-dd');
      for (const a of message.getAttachments()) {
        if (!/\.zip$/i.test(a.getName())) continue;
        const name = `${dateStr}_${a.getName()}`;
        if (!folder.getFilesByName(name).hasNext()) { folder.createFile(a.copyBlob()).setName(name); saved++; Logger.log(`저장 완료: ${name}`); }
      }
      done.add(message.getId());
    }
    if (touched) thread.addLabel(label);
  }
  props.setProperty('doneIds', JSON.stringify([...done].slice(-300)));
  Logger.log(`저장 ${saved}개`);
}

function install() {
  ScriptApp.getProjectTriggers().filter((t) => t.getHandlerFunction() === 'saveGmailAttachmentsToDrive').forEach((t) => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('saveGmailAttachmentsToDrive').timeBased().everyMinutes(30).create();
  saveGmailAttachmentsToDrive();
}
