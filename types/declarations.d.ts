/* eslint-disable */
declare module "kuzu" {
  export class Database {
    constructor(path: string);
  }
  export class Connection {
    constructor(database: Database);
    init(): Promise<void>;
    initSync(): void;
    execute(preparedStatement: any, params?: Record<string, unknown>): Promise<any>;
    executeSync(preparedStatement: any, params?: Record<string, unknown>): any;
    query(statement: string): Promise<any>;
    querySync(statement: string): any;
    prepare(statement: string): Promise<any>;
  }
  export class PreparedStatement {
    isSuccess(): boolean;
    getErrorMessage(): string;
  }
  export class QueryResult {
    hasNext(): boolean;
    getNext(): any;
    toString(): string;
  }
}

declare module "better-sqlite3" {
  interface Database {
    exec(sql: string): void;
    prepare(sql: string): {
      run(...params: any[]): void;
      all(...params: any[]): any[];
      get(...params: any[]): any;
    };
    close(): void;
  }
  interface DatabaseType {
    (path: string, options?: any): Database;
    new (path: string, options?: any): Database;
  }
  declare const BetterSqlite3: DatabaseType;
  export default BetterSqlite3;
}

declare module "@lancedb/lancedb" {
  export class Connection {
    tableNames(): Promise<string[]>;
    createTable(name: string, data: any[]): Promise<any>;
    openTable(name: string): Promise<any>;
  }
  export function connect(uri: string): Promise<Connection>;
}
